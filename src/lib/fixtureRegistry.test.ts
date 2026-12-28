import assert from "node:assert/strict";
import { test } from "node:test";
import { LEAGUES, getLeagueByCode, type LeagueConfig } from "../config/leagues.ts";
import providers from "../data/registry/providerIds.json" with { type: "json" };
import fixtureProviders from "../data/registry/fixtureProviders.json" with { type: "json" };
import type { Fixture } from "../engine/types.ts";
import { hasCanonicalIds } from "./canonicalIds.ts";
import { dataVersion } from "./clubOutlook.ts";
import { rosterTeams } from "./clubRegistry.ts";
import { publishedSchedule, restoreMatchdays, schedulesFor, seasonKeyFor } from "./fixtureRegistry.ts";
import type { ApiMatch } from "./footballData.ts";
import { reviewFootballData } from "./footballDataIdentity.ts";
import { attachXg, leagueClubPages } from "./leagueData.ts";
import { findMatch } from "./matches.ts";
import { decodeResults, encodeResults, encodeResultsV1 } from "./shareCodec.ts";
import pl from "./testdata/pl-2026-27-md9.json" with { type: "json" };

const reconcileFootballData = (league: LeagueConfig, matches: ApiMatch[]) => reviewFootballData(league, matches).data;
const premier = getLeagueByCode("PL")!;

test("published fixtures are unique and join the season roster in each domestic stage", () => {
  const all = new Set<number>();
  for (const league of LEAGUES.filter(l => !l.firstParty && !l.continental)) {
    const roster = new Set(rosterTeams(league.code, league.estadual ? 2027 : 2026).map(t => t.id));
    const stages = schedulesFor(league.code);
    assert.ok(stages.length > 0, league.code);
    for (const [key] of stages) {
      const { byId, teamIds, byPair } = publishedSchedule(key)!;
      if (teamIds) {
        assert.deepEqual(new Set(teamIds), roster);
        assert.equal(byPair.size, roster.size * (roster.size - 1));
      }
      for (const { id, homeId, awayId, date, matchday } of byId.values()) {
        assert.ok(Number.isSafeInteger(id) && id > 0 && !all.has(id), key + " event " + id);
        all.add(id);
        assert.ok(roster.has(homeId) && roster.has(awayId) && homeId !== awayId, key);
        assert.ok(Number.isInteger(matchday) && matchday > 0);
        assert.equal(new Date(date).toISOString().slice(0, 10), date);
      }
    }
  }
  for (const [raw, id] of Object.entries<number>(fixtureProviders.espnAliases)) {
    assert.ok(!all.has(Number(raw)) && all.has(id));
  }
  for (const id of Object.values<number>(fixtureProviders.footballData)) assert.ok(all.has(id));
});

// Deliberately unrelated external numbers, reverse order and a different
// matchday. Exercise verified IDs with changed names as well as roster aliases.
function feed(league: LeagueConfig): ApiMatch[] {
  const roster = rosterTeams(league.code, 2026);
  const schedule = publishedSchedule(seasonKeyFor(league.code, 2026))!;
  const side = (id: number) => {
    const mapped = Object.entries(providers.footballData).find(([, club]) => club === id);
    return mapped ? { id: Number(mapped[0]), name: "Renamed" } :
      { id: id + 1_000_000, name: roster.find(t => t.id === id)!.name };
  };
  return [...schedule.byId.values()].reverse().map((game, i) => ({
    id: 3000 + i, stage: "REGULAR_SEASON", matchday: null, status: "FINISHED",
    season: { id: 99, startDate: "2026-01-01", endDate: "2026-12-31" },
    utcDate: game.date + "T15:00:00Z", homeTeam: side(game.homeId), awayTeam: side(game.awayId),
    score: { fullTime: { home: 2, away: 1 } },
  }));
}

for (const league of LEAGUES.filter(l => !l.estadual && !l.espnOnly && !l.firstParty)) {
  test(league.code + " fallback retains canonical season, club order, URLs, rounds, fixture IDs and xG", () => {
    const matches = feed(league);
    const { data, clubIds, fixtureIds } = reviewFootballData(league, matches);
    assert.equal(clubIds.size, data.teams.length);
    assert.equal(fixtureIds.size, matches.length);
    assert.deepEqual(new Set(fixtureIds.values()), new Set(data.fixtures.map(f => f.id)));
    assert.equal(data.seasonKey, league.code + ":espn:2026");
    assert.equal(data.provider, "football-data");
    assert.ok(hasCanonicalIds(data));
    assert.ok(!hasCanonicalIds({ ...data, seasonKey: league.code + ":99" }));
    const schedule = publishedSchedule(data.seasonKey)!;
    assert.deepEqual(data.teams.map(t => t.id), schedule.teamIds);
    assert.deepEqual(leagueClubPages(league, data), leagueClubPages(league, { ...data, provider: "espn" }));
    assert.equal(data.fixtures.length, schedule.byId.size);
    for (const game of data.fixtures) {
      const original = schedule.byId.get(game.id)!;
      assert.equal(game.homeId, original.homeId);
      assert.equal(game.awayId, original.awayId);
      assert.equal(game.matchday, original.matchday);
      assert.deepEqual(game.result, { home: 2, away: 1 });
    }
    const id = data.fixtures[0]!.id;
    assert.deepEqual(attachXg(data, { [id]: [0.3, 1] }).xg, { [id]: [0.3, 1] });
    assert.notEqual(dataVersion(data), dataVersion({ ...data, deductions: { [data.teams[0]!.id]: 3 } }));
  });
}

test("a long postponement keeps the original fixture, prediction, odds round and published URL", () => {
  const matches = feed(premier);
  const opener = matches.at(-1)!;
  opener.utcDate = "2027-02-01T20:00:00Z";
  opener.status = "POSTPONED";
  opener.matchday = 22;
  const data = reconcileFootballData(premier, matches);
  data.teams = leagueClubPages(premier, data);
  const game = data.fixtures.find(f => f.id === 401879301)!;
  assert.equal(game.result, null);
  assert.equal(game.matchday, 1);
  const result = findMatch(premier, data, "arsenal-vs-coventry-city-2026-08-21");
  assert.ok(result && "moved" in result && result.moved.fixture === game);
  const predictions = { [game.id]: { home: 1, away: 0 } };
  for (const encode of [encodeResultsV1, encodeResults])
    assert.deepEqual(decodeResults(data.fixtures, encode(pl.fixtures, predictions)), predictions);
  const fresh = data.fixtures.map(f => ({ ...f, matchday: 23 }));
  assert.deepEqual(restoreMatchdays(data.seasonKey, fresh), data.fixtures);
  fresh[0]!.homeId = game.homeId + 999;
  assert.throws(() => restoreMatchdays(data.seasonKey, fresh), /conflicting/);
});

test("quarantine partial, ambiguous, mixed-season, unregistered or incompatible feeds", () => {
  const matches = feed(premier);
  const first = matches[0]!;
  const altered = (patch: Partial<ApiMatch>) => reconcileFootballData(premier, [{ ...first, ...patch }, ...matches.slice(1)]);
  assert.throws(() => reconcileFootballData(premier, matches.slice(1)), /incomplete/);
  assert.throws(() => altered({ id: matches[1]!.id }), /event/);
  assert.throws(() => altered({ homeTeam: first.awayTeam, awayTeam: first.homeTeam }), /event/);
  assert.throws(() => altered({ season: { ...first.season!, id: 88 } }), /season/);
  assert.throws(() => altered({ homeTeam: { id: 359, name: "Unknown" } }), /club/);
  assert.throws(() => altered({ score: { fullTime: { home: -1, away: 2 } } }), /invalid result/);
  assert.throws(() => altered({ stage: "FINAL" }), /knockout/);
  assert.throws(() => reconcileFootballData(premier, matches.map(m => ({ ...m, utcDate: "2026-08-10T12:00Z" }))), /schedule mismatch/);
});

test("older V2 predictions open, new codes reject equal-length changes to IDs or participants", () => {
  const games: Fixture[] = [11, 22].map(id => ({ id, homeId: 1, awayId: 2, matchday: 1, utcDate: "", result: null }));
  const predictions = { 22: { home: 2, away: 0 } };
  assert.deepEqual(decodeResults(games, "AgIBAUAs"), predictions);
  const code = encodeResults(games, predictions);
  assert.deepEqual(decodeResults([...games].reverse(), code), predictions);
  assert.equal(decodeResults(games.map(f => ({ ...f, id: f.id + 1 })), code), null);
  assert.equal(decodeResults(games.map(f => ({ ...f, homeId: f.awayId, awayId: f.homeId })), code), null);
});
