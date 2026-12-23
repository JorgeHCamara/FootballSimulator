import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { CUPS } from "../config/cups.ts";
import { getLeagueByCode, LEAGUES } from "../config/leagues.ts";
import archives from "../data/registry/archives.json" with { type: "json" };
import pl from "../data/seasons/PL/2026.json" with { type: "json" };
import overrides from "../data/overrides/PL.json" with { type: "json" };
import { hasCanonicalIds } from "./canonicalIds.ts";
import { getCupData } from "./cupData.ts";
import { getLeagueBase, getPastSeasonData, sourceData } from "./leagueData.ts";
import { locateMatch } from "./matchPreview.ts";
import { leagueMatches } from "./matches.ts";
import { refreshLeagues, runtimeKeepers } from "./refreshRun.ts";
import { withRequestScope } from "./requestScope.ts";
import { readSettledMatch } from "./settledMatch.ts";
import { DEFAULT_DATA_URL } from "./publishedData.ts";
import { SEASON_BRANCH_URL } from "./seasonFiles.ts";

const league = getLeagueByCode("PL")!;
function offline(t: TestContext, env: Record<string, string> = {}) {
  const original = process.env;
  process.env = { ...original, FOOTSIMU_SAMPLE_DATA: "0", FOOTSIMU_DATA_URL: "off", FOOTBALL_DATA_API_KEY: "unused", ...env };
  delete process.env.FOOTSIMU_STORED_SEASONS;
  delete process.env.FOOTSIMU_SEASON_URL;
  Object.assign(process.env, env);
  t.after(() => { process.env = original; });
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-20T12:00Z") });
}

test("default site and forced refresh work with both APIs blocked, including after year rollover", async t => {
  offline(t);
  const network = t.mock.method(globalThis, "fetch", async () => { throw new Error("unexpected network"); });
  for (const l of LEAGUES) assert.equal((await getLeagueBase(l)).provider, "first-party");
  for (const c of CUPS) assert.equal((await getCupData(c)).provider, "first-party");
  const run = await refreshLeagues({ full: true }, { expire: assert.fail, ...runtimeKeepers });
  assert.equal(run.scoreboards + run.fetched + run.cups.fetched + run.continental.fetched, 0);
  assert.deepEqual(run.refreshed, []);
  t.mock.timers.setTime(Date.parse("2027-08-01T12:00Z"));
  for (const code of ["PL", "BSA"]) assert.equal((await getLeagueBase(getLeagueByCode(code)!)).seasonYear, 2026);
  for (const c of CUPS) assert.equal((await getCupData(c)).seasonKey, c.code + ":2026");
  assert.equal(network.mock.callCount(), 0);
});

test("the 33 prior domestic seasons retain all match addresses, results and canonical team IDs offline", async t => {
  offline(t);
  const network = t.mock.method(globalThis, "fetch", async () => { throw new Error("unexpected network"); });
  let games = 0;
  for (const key of Object.keys(archives)) {
    const l = getLeagueByCode(key.split(":")[0]!)!;
    const data = (await getPastSeasonData(l, 2025))!;
    assert.equal(data.seasonYear, 2025);
    assert.ok(hasCanonicalIds(data));
    games += leagueMatches(l, data).length;
  }
  assert.equal(games, 11800);
  const old = (await sourceData(league, 2025))!;
  const game = leagueMatches(league, old)[0]!;
  const found = await locateMatch(league.slug, game.slug);
  assert.ok(found && !("moved" in found));
  assert.deepEqual(found.result, game.fixture.result);
  assert.ok(await readSettledMatch(league, game.slug));
  assert.equal(await getPastSeasonData(league, 2024), undefined);
  assert.equal(network.mock.callCount(), 0);
});

for (const status of ["live", "postponed", "finished"]) {
  test("match page uses the published " + status + " correction without a separate match-day request", async t => {
    offline(t, { FOOTSIMU_SEASON_URL: "data", FOOTSIMU_STORED_SEASONS: "PL:2026" });
    const game = pl.fixtures.find(f => f.status === "scheduled")!;
    t.mock.timers.setTime(Date.parse(game.utcDate) + 105 * 60000);
    const score = status === "finished" ? { home: 3, away: 1 } : undefined;
    const network = t.mock.method(globalThis, "fetch", async (url: string) => {
      assert.equal(url, SEASON_BRANCH_URL + "/published/seasons/PL/2026.json");
      return Response.json({ season: pl, overrides: { ...overrides, fixtures: [{ id: game.id, status, score }] } });
    });
    await withRequestScope(async () => {
      const data = await getLeagueBase(league);
      const match = leagueMatches(league, data).find(m => m.fixture.id === game.id)!;
      const found = await locateMatch(league.slug, match.slug);
      assert.ok(found && !("moved" in found));
      assert.equal(found.state, score ? "played" : status === "live" ? "live" : "off");
      assert.deepEqual(found.result, score ?? null);
      assert.deepEqual(found.result, match.fixture.result);
    });
    assert.equal(network.mock.callCount(), 1);
  });
}

test("a partial rollout keeps other seasons on reviewed files and preview reads never use main", async t => {
  offline(t, { FOOTSIMU_SEASON_URL: "data", FOOTSIMU_STORED_SEASONS: "PL:2026", VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_SHA: "a".repeat(40), FOOTSIMU_DATA_URL: "" });
  const base = DEFAULT_DATA_URL.replace(/main$/, "a".repeat(40));
  const network = t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.ok(url.startsWith(base + "/src/data/"));
    return new Response(readFileSync(url.slice(base.length + 1), "utf8"));
  });
  assert.equal((await getLeagueBase(getLeagueByCode("BSA")!)).provider, "first-party");
  assert.equal((await getPastSeasonData(league, 2025))?.provider, "first-party");
  assert.equal(network.mock.callCount(), 3);
});

test("bad historical content fails validation without a live fallback", async t => {
  offline(t, { FOOTSIMU_SEASON_URL: "https://example.org/preview" });
  const network = t.mock.method(globalThis, "fetch", async () => new Response("{}"));
  await assert.rejects(getPastSeasonData(league, 2025), /Incorrect archived season/);
  assert.equal(network.mock.callCount(), 1);
});
