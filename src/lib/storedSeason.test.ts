import assert from "node:assert/strict";
import { test } from "node:test";
import { getLeagueByCode } from "../config/leagues.ts";
import pl from "../data/seasons/PL/2026.json" with { type: "json" };
import overrides from "../data/overrides/PL.json" with { type: "json" };
import { cacheOnly, isNotCached } from "./cacheOnly.ts";
import { hasCanonicalIds } from "./canonicalIds.ts";
import { sharesEspnIds } from "./clubCompetitions.ts";
import { dataVersion } from "./clubOutlook.ts";
import { publishedSchedule } from "./fixtureRegistry.ts";
import { attachXg, freshLeagueData, getLeagueBase, getPastSeasonData, leagueClubPages, uncachedLeagueData } from "./leagueData.ts";
import { findMatch, leagueMatches } from "./matches.ts";
import { fetchSeasonFiles } from "./publishedData.ts";
import { refreshLeagues } from "./refreshRun.ts";
import { withRequestScope } from "./requestScope.ts";
import { readStoredSeason, useStoredSeason } from "./seasonStore.ts";
import { parseStoredSeason } from "./storedSeason.ts";

const league = getLeagueByCode("PL")!;
const original = pl.fixtures.find(f => f.id === 401879301)!;
const id = original.id;
const clean = { ...overrides, fixtures: [], deductions: {} };
const apply = (patch: object, season: unknown = pl) =>
  parseStoredSeason(league, 2026, season, { ...clean, fixtures: [{ id, ...patch }] });
const match = (season: ReturnType<typeof apply>) => season.data.fixtures.find(f => f.id === id)!;

test("both pilot seasons join every registered fixture and preserve projections, links and club IDs", async () => {
  for (const code of ["PL", "BSA"]) {
    const config = getLeagueByCode(code)!;
    const { data } = await readStoredSeason(config, 2026);
    const key = code + ":espn:2026";
    const schedule = publishedSchedule(key)!;
    assert.equal(data.seasonKey, key);
    assert.equal(data.season, code === "BSA" ? "2026" : "2026/27");
    assert.equal(data.provider, "first-party");
    assert.ok(hasCanonicalIds(data));
    assert.equal(sharesEspnIds(data), "espn");
    assert.deepEqual(data.teams.map(t => t.id), schedule.teamIds);
    assert.equal(data.fixtures.length, 380);
    const teams = leagueClubPages(config, data);
    assert.equal(leagueMatches(config, { ...data, teams }).length, 380);
    for (const f of data.fixtures) {
      const game = schedule.byId.get(f.id)!;
      assert.deepEqual([f.matchday, f.homeId, f.awayId], [game.matchday, game.homeId, game.awayId]);
    }
    const played = data.fixtures.find(f => f.result)!;
    assert.deepEqual(attachXg(data, { [played.id]: [1.5, 0.8] }).xg, { [played.id]: [1.5, 0.8] });
  }
  assert.equal(hasCanonicalIds({ provider: "first-party", seasonKey: "BSC:2026" }), false);
});

test("manual scores and deductions win on every import without mutating the original", () => {
  const season = { ...pl, deductions: { 359: 4, 388: 3 } };
  const before = parseStoredSeason(league, 2026, season, clean);
  const correction = { ...clean, fixtures: [{ id, score: { home: 2, away: 3 } }], deductions: { 359: 0, 388: 5 } };
  const corrected = parseStoredSeason(league, 2026, season, correction);
  assert.deepEqual(corrected.data.deductions, { 388: 5 });
  assert.deepEqual(match(corrected).result, { home: 2, away: 3 });
  const changed = { ...season, fixtures: season.fixtures.map(f => f.id === id ? { ...f, score: { home: 6, away: 1 } } : f) };
  assert.deepEqual(parseStoredSeason(league, 2026, changed, correction), corrected);
  assert.deepEqual(parseStoredSeason(league, 2026, season, clean), before);
  assert.notEqual(dataVersion(before.data), dataVersion(corrected.data));
});

test("postponement clears results, retains published URLs and rounds, and only final scores count", () => {
  const moved = apply({ status: "postponed", utcDate: "2027-01-06T19:00Z", venue: "New ground" });
  const game = match(moved);
  assert.equal(game.result, null);
  assert.equal(game.matchday, 1);
  assert.equal(moved.states[id], "off");
  assert.equal(moved.data.venues?.[id], "New ground");
  assert.equal(moved.data.fixtures[0]!.id === id, false);
  const data = { ...moved.data, teams: leagueClubPages(league, moved.data) };
  const old = findMatch(league, data, "arsenal-vs-coventry-city-2026-08-21");
  assert.ok(old && "moved" in old && old.moved.fixture.id === id);
  assert.equal(apply({ status: "live" }).states[id], "live");
  assert.equal(match(apply({ status: "scheduled" })).result, null);
  assert.deepEqual(match(apply({ status: "awarded", score: { home: 3, away: 0 } })).result, { home: 3, away: 0 });
});

test("reject wrong seasons, partial or duplicate files, unknown teams, identity edits and inconsistent results", () => {
  for (const change of [
    { year: 2027 }, { code: "BSA" }, { version: 2 }, { fixtures: pl.fixtures.slice(1) },
    { fixtures: [...pl.fixtures, original] }, { deductions: { 9999999: 3 } }, { groups: [] },
  ]) assert.throws(() => parseStoredSeason(league, 2026, { ...pl, ...change }, clean), /Invalid stored season/);
  for (const change of [
    { year: 2027 }, { code: "BSA" }, { fixtures: [original, original] }, { deductions: { 359: -1 } },
    { deductions: { 359: 1.5 } }, { deductions: { 9999999: 4 } }, { fixtures: [{ id: 123, status: "live" }] },
  ]) assert.throws(() => parseStoredSeason(league, 2026, pl, { ...clean, ...change }), /Invalid stored season/);
  for (const change of [
    { homeId: 1 }, { matchday: 7 }, { status: "typo" }, { score: { home: -1, away: 0 } },
    { status: "scheduled", score: { home: 1, away: 1 } }, { utcDate: "2026-02-30T15:00Z" },
    { utcDate: "2027-02-01T15:00" }, { utcDate: "2029-01-01T00:00Z" }, { venue: "" },
  ]) assert.throws(() => apply(change), /Invalid stored season/);
  const broken = { ...pl, fixtures: pl.fixtures.map(f => f.id === id ? { ...f, score: undefined } : f) };
  assert.throws(() => apply({ score: { home: 1, away: 2 } }, broken), /missing score/);
});

test("group membership is complete, exclusive and can be corrected as one set", () => {
  const config = { ...league, groups: getLeagueByCode("MLS")!.groups! };
  const ids = publishedSchedule("PL:espn:2026")!.teamIds!;
  const groups = config.groups.map(({ id }, i) => ({ id, teamIds: ids.slice(10 * i, 10 * i + 10) }));
  const changed = groups.map((g, i) => ({ ...g, teamIds: groups[1 - i]!.teamIds }));
  const season = { ...pl, groups };
  assert.deepEqual(parseStoredSeason(config, 2026, season, { ...clean, groups: changed }).data.groups, changed);
  assert.throws(() => parseStoredSeason(config, 2026, season, { ...clean, groups: [groups[0], changed[1]] }), /membership/);
  assert.throws(() => parseStoredSeason(config, 2026, { ...pl, groups: groups.slice(1) }, clean), /group count/);
});

test("activation is scoped by competition and year and never replaces sample mode", () => {
  const env = { FOOTSIMU_STORED_SEASONS: "BSA:2026, PL:2026" };
  assert.equal(useStoredSeason("PL", 2026, {}), false);
  assert.equal(useStoredSeason("PL", 2026, env), true);
  assert.equal(useStoredSeason("BSA", 2026, env), true);
  assert.equal(useStoredSeason("PL", 2027, env), false);
  assert.equal(useStoredSeason("PD", 2026, env), false);
  assert.equal(useStoredSeason("PL", 2026, { ...env, FOOTSIMU_SAMPLE_DATA: "1" }), false);
});

test("stored page, archive, historical, refresh and cache-only reads avoid both sports APIs", async t => {
  const env = process.env;
  process.env = { ...env, FOOTSIMU_STORED_SEASONS: "PL:2026", FOOTSIMU_SAMPLE_DATA: "0", FOOTSIMU_SEASON_URL: "off" };
  t.after(() => { process.env = env; });
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-19T12:00Z") });
  const network = t.mock.method(globalThis, "fetch", async () => { throw new Error("unexpected network"); });
  const current = await getLeagueBase(league);
  assert.equal(current.provider, "first-party");
  assert.deepEqual(await freshLeagueData(league, { xg: false }), current);
  assert.deepEqual(await uncachedLeagueData(league), current);
  assert.deepEqual(await uncachedLeagueData(league, 2026), current);
  assert.deepEqual(await cacheOnly(() => getPastSeasonData(league, 2026)), current);
  const run = await refreshLeagues({ only: "PL", full: true }, {
    expire: () => assert.fail("unexpected expiry"), cups: [], continental: [],
  });
  assert.equal(run.fetched, 0);
  assert.equal(run.results[0]?.why, "own-data");
  assert.equal(network.mock.callCount(), 0);
});

test("published facts and corrections share one request-scoped entry, with no mixed fallback on failure", async t => {
  const env = process.env;
  const base = "https://example.org/data";
  process.env = { ...env, FOOTSIMU_SEASON_URL: base, FOOTSIMU_DATA_TOKEN: "unrelated" };
  t.after(() => { process.env = env; });
  let missing = false;
  const network = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(init.cache, "no-store");
    assert.equal(init.headers, undefined);
    if (url === base + "/src/data/seasons/PL/2026.json") return Response.json(pl);
    assert.equal(url, base + "/src/data/overrides/PL.json");
    return missing ? new Response(null, { status: 404 }) : Response.json({ ...clean, deductions: { 359: 2 } });
  });
  await withRequestScope(async () => {
    const a = await readStoredSeason(league, 2026);
    assert.equal(await readStoredSeason(league, 2026), a);
    assert.deepEqual(a.data.deductions, { 359: 2 });
  });
  assert.equal(network.mock.callCount(), 2);
  await assert.rejects(cacheOnly(() => readStoredSeason(league, 2026)), isNotCached);
  assert.equal(network.mock.callCount(), 2);
  missing = true;
  await assert.rejects(readStoredSeason(league, 2026), /missing season or overrides/);
  await assert.rejects(fetchSeasonFiles({ base }, "../PL", 2026), /Invalid season path/);
  assert.equal(network.mock.callCount(), 4);
});
