import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { getLeagueByCode } from "../config/leagues.ts";
import type { Fixture, ResultMap, Team } from "../engine/types.ts";
import { CARD_NOT_FOUND_HEADERS, cardNotFound } from "./cardCache.ts";
import { cacheOnly, isCacheOnly, NotCached } from "./cacheOnly.ts";
import { withClubPages } from "./clubs.ts";
import { espnFetch } from "./espn.ts";
import { request } from "./footballData.ts";
import { fetchPublishedText } from "./publishedData.ts";
import type { LeagueData } from "./leagueData.ts";
import { scenarioOutcome, scenarioTable } from "./scenario.ts";
import { sharedLeagueOutlook } from "./sharedOutlook.ts";

/*
 * A card never fetches a feed or runs a season (src/lib/cacheOnly.ts): inside
 * cacheOnly every way out to ESPN, football-data.org and the published files,
 * and the start of a season run, throws NotCached without doing anything; an
 * address that names nothing is a cacheable 404 before anything is read or
 * drawn; the share card shows its predicted table without simulating.
 */

const pl = getLeagueByCode("PL")!;
const snap = JSON.parse(readFileSync(new URL("./testdata/pl-2026-27-md9.json", import.meta.url), "utf8")) as { teams: Team[]; fixtures: Fixture[] };
const plData: LeagueData = { teams: withClubPages(pl, snap.teams), fixtures: snap.fixtures, season: "2026/27", seasonKey: "PL:espn:2026", seasonYear: 2026, source: "live" };

/** A fetch that fails the test if anything calls it. */
const noFetch = (async () => assert.fail("nothing may be fetched")) as typeof fetch;

describe("a card's cache-only reads", () => {
  it("is on only inside cacheOnly, and follows the work through its awaits", async () => {
    assert.equal(isCacheOnly(), false);
    const inside = await cacheOnly(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      return isCacheOnly();
    });
    assert.equal(inside, true);
    assert.equal(isCacheOnly(), false);
  });

  it("never asks ESPN, football-data.org or the published files", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = noFetch;
    try {
      await assert.rejects(cacheOnly(() => espnFetch("https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard")), NotCached);
      await assert.rejects(cacheOnly(() => request("/competitions/PL/matches", "key", {}, noFetch, 0)), NotCached);
      await assert.rejects(cacheOnly(() => fetchPublishedText({ base: "https://example.invalid" }, "snapshots", "PL", noFetch)), NotCached);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("never starts the 10,000-season run (no data cache here: a page would run it on the spot)", async () => {
    // A league with no run stored: a page works it out, a card gets NotCached at once.
    const other: LeagueData = { ...plData, seasonKey: "PL:espn:2026:cache-only-test", fixtures: plData.fixtures.map((f) => ({ ...f })) };
    const start = performance.now();
    await assert.rejects(cacheOnly(() => sharedLeagueOutlook(pl, other)), NotCached);
    assert.ok(performance.now() - start < 1000, "refused before simulating");
  });
});

describe("a card address that names nothing", () => {
  // Each card route's own 404s (an unknown language, league, club, game or round) are checked on a built site by
  // e2e/cost.cjs: the card modules draw with next/og (.tsx), which these tests can't load.
  it("is a 404 kept a day by the CDN, with no body", async () => {
    const res = cardNotFound();
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("Cache-Control"), CARD_NOT_FOUND_HEADERS["Cache-Control"]);
    assert.match(res.headers.get("Cache-Control") ?? "", /^public, .*s-maxage=86400/);
    assert.equal((await res.arrayBuffer()).byteLength, 0);
  });
});

describe("the share card's table", () => {
  it("is the predicted table as it stands, without a run: the same rows and zones as the simulated outcome", () => {
    // Half the remaining games predicted as home wins.
    const open = plData.fixtures.filter((f) => !f.result);
    const predictions: ResultMap = Object.fromEntries(open.slice(0, Math.floor(open.length / 2)).map((f) => [f.id, { home: 1, away: 0 }]));
    const table = scenarioTable(pl, plData, predictions)!;
    const simulated = scenarioOutcome(pl, plData, predictions, 200)!;
    assert.equal(table.iterations, 0, "nothing simulated");
    assert.deepEqual(
      table.rows.map((r) => [r.teamId, r.position, r.points, r.zone?.kind]),
      simulated.rows.map((r) => [r.teamId, r.position, r.points, r.zone?.kind]),
    );
    assert.ok(table.rows.every((r) => r.chance === undefined), "no chances on it");
    assert.equal(table.complete, false);
    // Games still to play: the leader, on top (not called champion, no chance).
    assert.deepEqual(table.headline, { kind: "top", teamId: table.rows[0]!.teamId, chance: 0 });
  });

  it("every game predicted: the champion (or a big club relegated), as the simulated outcome has it", () => {
    const predictions: ResultMap = Object.fromEntries(plData.fixtures.filter((f) => !f.result).map((f) => [f.id, { home: 2, away: 2 }]));
    const table = scenarioTable(pl, plData, predictions)!;
    const simulated = scenarioOutcome(pl, plData, predictions, 50)!;
    assert.equal(table.complete, true);
    assert.equal(table.headline.kind, simulated.headline.kind);
    assert.equal(table.headline.teamId, simulated.headline.teamId);
  });
});
