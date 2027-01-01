import assert from "node:assert/strict";
import { before, it, mock } from "node:test";
import { doubleRoundRobin } from "../engine/schedule.ts";
import type { LeagueConfig } from "../config/leagues.ts";
import { getLeagueData, type LeagueData } from "./leagueData.ts";
import { countryStart } from "./myWorldStart.ts";
import { ARGENTINA, BRAZIL, divisionConfig } from "./worldCountries.ts";

const fixtures = new Map<string, LeagueData>();
before(async () => {
  process.env.FOOTSIMU_SAMPLE_DATA = "1";
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 1) });
  for (const code of [...BRAZIL, ...ARGENTINA]) {
    fixtures.set(code, await getLeagueData(divisionConfig(code)));
  }
});

// Stand in for the feeds with distinct match IDs for each year's data.
function feed(year: number) {
  return async (config: LeagueConfig): Promise<LeagueData> => {
    const data = fixtures.get(config.code)!;
    return { ...data, source: "live", seasonYear: year,
      fixtures: data.fixtures.map(f => ({ ...f, id: year * 100000 + f.id })) };
  };
}

it("keeps Brazil on the committed Série C year and reads only rolled divisions from history", async () => {
  const reads: string[] = [];
  const brazil = await countryStart("BRA", config => feed(config.code === "BSA" ? 2027 : 2026)(config), async (config, year) => {
    reads.push(config.code);
    assert.equal(year, 2026);
    return feed(year)(config);
  }, false);
  assert.deepEqual(reads, ["BSA"]);
  assert.deepEqual(brazil.map(x => x.league?.year), [2026, 2026, 2026]);
  assert.equal(brazil[0]!.league!.games[0]![0], 202600000 + fixtures.get("BSA")!.fixtures[0]!.id);
});

it("waits for both Argentine tournaments, then switches independently of Brazil", async () => {
  const partial = await countryStart("ARG", async config => ({
    ...await feed(2027)(config), tournaments: undefined,
  }), feed(2026), false);
  assert.deepEqual(partial.map(x => x.league?.year), [2026, 2026]);
  assert.ok(partial[0]!.league!.playoffGames?.length);
  const ready = await countryStart("ARG", feed(2027), async () => assert.fail("unexpected fallback"), false);
  assert.deepEqual(ready.map(x => x.league?.year), [2027, 2027]);
});

it("never substitutes sample or wrong-year data for an unavailable previous season", async () => {
  for (const past of [getLeagueData, feed(2027), async () => undefined]) {
    const result = await countryStart("ARG", config => feed(config.code === "ARG" ? 2026 : 2027)(config), past, false);
    assert.deepEqual(result.map(x => x.league?.year), [2026, undefined]);
  }
});

it("requires Série C's expanded 24-club field before Brazil switches to 2027", async () => {
  const partial = await countryStart("BRA", feed(2027), feed(2026), false);
  assert.deepEqual(partial.map(x => x.league?.year), [2026, 2026, 2026]);

  const ready = await countryStart("BRA", async config => {
    const data = await feed(2027)(config);
    if (config.code !== "BSC") return data;
    const teams = fixtures.get("PN")!.teams.slice(0, 24);
    const games = doubleRoundRobin(teams.map(team => team.id), "2027-04-04T15:00:00Z");
    return { ...data, teams, fixtures: games.filter(game => game.matchday <= 23), postseason: [] };
  }, async () => assert.fail("unexpected fallback"), false);
  assert.deepEqual(ready.map(x => x.league?.year), [2027, 2027, 2027]);
});
