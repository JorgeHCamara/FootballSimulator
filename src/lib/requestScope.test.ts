import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { getLeagueByCode } from "../config/leagues.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { withClubPages } from "./clubs.ts";
import type { LeagueData } from "./leagueData.ts";
import { countRead, countWrite, memoPerRequest, readsEntry, readsSoFar, withRequestScope } from "./requestScope.ts";
import { sharedLeagueOutlook } from "./sharedOutlook.ts";

const pl = getLeagueByCode("PL")!;
const snap = JSON.parse(readFileSync(new URL("./testdata/pl-2026-27-md9.json", import.meta.url), "utf8")) as { teams: Team[]; fixtures: Fixture[] };
const plData: LeagueData = { teams: withClubPages(pl, snap.teams), fixtures: snap.fixtures, season: "2026/27", seasonKey: "PL:espn:2026", seasonYear: 2026, source: "live" };

describe("what a request shares (#222)", () => {
  it("one answer per key, whoever asks: a rejection too", async () => {
    await withRequestScope(async () => {
      let works = 0;
      const make = () => memoPerRequest("k", async () => ++works);
      assert.deepEqual(await Promise.all([make(), make(), make()]), [1, 1, 1]);
      assert.equal(await memoPerRequest("other", async () => 7), 7, "another key: its own work");
      const failing = () => memoPerRequest("bad", async () => { throw new Error("no"); });
      await assert.rejects(failing(), /no/);
      await assert.rejects(failing(), /no/);
    });
  });

  it("two requests do not share", async () => {
    let works = 0;
    const make = () => memoPerRequest("k", async () => ++works);
    assert.equal(await withRequestScope(make), 1);
    assert.equal(await withRequestScope(make), 2);
  });

  it("two calls with equal but distinct data objects read each entry once (the page and its metadata)", async () => {
    await withRequestScope(async () => {
      const again: LeagueData = { ...plData, teams: [...plData.teams], fixtures: [...plData.fixtures] };
      assert.notEqual(again, plData);
      const [a, b] = await Promise.all([sharedLeagueOutlook(pl, plData), sharedLeagueOutlook(pl, again)]);
      assert.ok(a);
      assert.equal(a, b, "the same outlook");
      // After the first, the page's later asks are free too.
      assert.equal(await sharedLeagueOutlook(pl, structuredClone(plData)), a);
      const counter = readsSoFar();
      assert.equal(counter.byOp.get("league-pages"), 1, "the marker entry is read once");
      assert.equal(counter.byOp.get("league-outlook"), 1, "the run is read once");
    });
  });

  it("different data (another version) is another read", async () => {
    await withRequestScope(async () => {
      const played: LeagueData = { ...plData, fixtures: plData.fixtures.map((f, i) => (i === plData.fixtures.findIndex((x) => !x.result) ? { ...f, result: { home: 2, away: 2 } } : f)) };
      await sharedLeagueOutlook(pl, plData);
      await sharedLeagueOutlook(pl, played);
      assert.equal(readsSoFar().byOp.get("league-outlook"), 2);
    });
  });

  it("counts reads and writes, and reports the top readers", () => {
    withRequestScope(() => {
      for (const op of ["league-data", "league-data", "league-data", "berths", "berths", "quiz-day"]) countRead(op);
      countWrite();
      const entry = readsEntry("club", readsSoFar(), 2);
      assert.equal(entry.op, "cache-reads");
      assert.equal(entry.route, "club");
      assert.equal(entry.reads, 6);
      assert.equal(entry.writes, 1);
      assert.equal(entry.top, "league-data=3,berths=2");
    });
  });
});
