import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { getLeagueByCode } from "../config/leagues.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { leagueOutlook } from "./clubOutlook.ts";
import { withClubPages } from "./clubs.ts";
import { homeSimResponse, type HomeSimReads } from "./homeSimRoute.ts";
import type { LeagueData } from "./leagueData.ts";

/*
 * /api/home-sim/{code} is kept 30 minutes whatever it answers: it answers a
 * pack, or null when there's truly none, and never a failed read's fallback
 * (src/lib/homeSimRoute.ts).
 */

const pl = getLeagueByCode("PL")!;
const snap = JSON.parse(readFileSync(new URL("./testdata/pl-2026-27-md9.json", import.meta.url), "utf8")) as { teams: Team[]; fixtures: Fixture[] };
const data: LeagueData = { teams: withClubPages(pl, snap.teams), fixtures: snap.fixtures, season: "2026/27", seasonKey: "PL:espn:2026", seasonYear: 2026, source: "live" };
const outlook = leagueOutlook(pl, data, 300)!;
const ok: HomeSimReads = { data: async () => data, outlook: async () => outlook, building: false };
const down = (building: boolean): HomeSimReads => ({ data: async () => Promise.reject(new Error("ESPN down")), outlook: async () => outlook, building });

describe("the home page's simulator route", () => {
  it("a hero league with games left: its pack", async () => {
    const res = await homeSimResponse("PL", ok);
    assert.equal(res.status, 200);
    const pack = await res.json();
    assert.equal(pack.teams.length, 20);
    assert.ok(pack.games.length > 0);
  });

  it("none to play (the season over, or no outlook for it): null, a real answer", async () => {
    const over = { ...data, fixtures: data.fixtures.map((f) => ({ ...f, result: f.result ?? { home: 1, away: 0 } })) };
    const res = await homeSimResponse("PL", { ...ok, data: async () => over, outlook: async () => leagueOutlook(pl, over, 300) });
    assert.equal(res.status, 200);
    assert.equal(await res.json(), null);
    const none = await homeSimResponse("PL", { ...ok, outlook: async () => null });
    assert.equal(await none.json(), null);
  });

  it("a failed read is never answered: thrown at run time (the cache keeps the last good answer)", async () => {
    await assert.rejects(homeSimResponse("PL", down(false)), /ESPN down/);
    await assert.rejects(homeSimResponse("PL", { ...ok, outlook: async () => Promise.reject(new Error("no run")) }), /no run/);
  });

  it("during the build: a 503 Next doesn't write, not a null kept 30 minutes", async () => {
    const res = await homeSimResponse("PL", down(true));
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("cache-control"), "no-store");
  });

  it("only the hero's leagues", async () => {
    assert.equal((await homeSimResponse("SA", ok)).status, 404);
    assert.equal((await homeSimResponse("XX", ok)).status, 404);
  });
});
