import assert from "node:assert/strict";
import { test } from "node:test";
import { getLeagueByCode, LEAGUES } from "../config/leagues.ts";
import { sharesEspnIds } from "./clubCompetitions.ts";
import { publishedSchedule, schedulesFor } from "./fixtureRegistry.ts";
import { getLeagueBase, getPastSeasonData } from "./leagueData.ts";
import { leagueMatches } from "./matches.ts";
import { refreshLeagues } from "./refreshRun.ts";
import { domesticKeys } from "./seasonFiles.ts";
import { readStoredSeason, useStoredSeason } from "./seasonStore.ts";

test("all reviewed domestic tables and playoffs load offline with their registered matchdays and IDs", async t => {
  const old = process.env;
  process.env = { ...old, FOOTSIMU_STORED_SEASONS: "domestic:2026", FOOTSIMU_SAMPLE_DATA: "0", FOOTSIMU_SEASON_URL: "off" };
  t.after(() => { process.env = old; });
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-20T12:00Z") });
  const network = t.mock.method(globalThis, "fetch", async () => { throw new Error("unexpected network"); });
  const leagues = LEAGUES.filter(l => !l.continental && !l.estadual && !l.firstParty);
  assert.deepEqual(new Set(domesticKeys), new Set(leagues.map(l => l.code + ":2026")));
  for (const league of LEAGUES) {
    assert.equal(useStoredSeason(league.code, 2026), leagues.includes(league));
    assert.equal(useStoredSeason(league.code, 2027), false);
  }
  let tables = 0, matches = 0, playoffs = 0;
  for (const league of leagues) {
    const data = await getLeagueBase(league);
    assert.equal(data.provider, "first-party");
    assert.equal(sharesEspnIds(data), "espn");
    assert.deepEqual(await getPastSeasonData(league, 2026), data);
    const stages = data.tournaments ?? [data];
    assert.equal(data.seasonKey, stages[0]!.seasonKey);
    assert.deepEqual(new Set(stages.map(s => s.seasonKey)), new Set(schedulesFor(league.code).map(([key]) => key)));
    const ids = new Set<number>();
    for (const stage of stages) {
      const schedule = publishedSchedule(stage.seasonKey)!;
      assert.equal(stage.fixtures.length, schedule.byId.size);
      tables++;
      for (const f of stage.fixtures) {
        const game = schedule.byId.get(f.id)!;
        assert.deepEqual([f.homeId, f.awayId, f.matchday], [game.homeId, game.awayId, game.matchday]);
        ids.add(f.id);
      }
      playoffs += stage.postseason?.length ?? 0;
    }
    assert.deepEqual(new Set(leagueMatches(league, data).map(m => m.fixture.id)), ids);
    matches += ids.size;
    const run = await refreshLeagues({ only: league.code, full: true }, {
      expire: () => assert.fail("unexpected expiry"), cups: [], continental: [],
    });
    assert.equal(run.results[0]?.why, "own-data");
  }
  assert.deepEqual({ tables, matches, playoffs }, { tables: 41, matches: 12166, playoffs: 113 });
  assert.equal(network.mock.callCount(), 0);
});

test("domestic formats retain local tournament names, groups, split phases and points deductions", async t => {
  const env = process.env;
  process.env = { ...env, FOOTSIMU_SEASON_URL: "off" };
  t.after(() => { process.env = env; });
  const load = async (code: string) => (await readStoredSeason(getLeagueByCode(code)!, 2026)).data;
  const mx = await load("MX");
  assert.deepEqual(mx.tournaments?.map(t => t.season), ["Clausura 2027", "Apertura 2026"]);
  assert.deepEqual(mx.tournaments?.[1]?.postseason?.at(-1)?.penalties, { home: 4, away: 5 });
  assert.deepEqual((await load("URU")).tournaments?.[1]?.groups?.map(g => g.teamIds.length), [8, 8]);
  assert.deepEqual((await load("MLS")).groups?.map(g => g.teamIds.length), [15, 15]);
  const ecu = await load("ECU");
  assert.deepEqual(ecu.groups?.map(g => g.teamIds.length), [6, 4, 6]);
  assert.equal(ecu.firstPhaseIds?.length, 252);
  assert.ok(ecu.firstPhaseIds?.every(id => ecu.fixtures.some(f => f.id === id)));
  assert.deepEqual((await load("GSL")).deductions, { 20043: 3 });
  assert.deepEqual((await load("PER")).deductions, { 10122: 5 });
});
