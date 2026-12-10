import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CUPS } from "../config/cups.ts";
import { LEAGUES } from "../config/leagues.ts";
import type { CupData } from "./cupData.ts";
import { clientCup, clientCupData, clientLeague } from "./clientConfig.ts";
import { packStrengths, unpackStrengths } from "./strengthPack.ts";
import { unpackTeams } from "./teamPack.ts";

describe("what a client component gets of a competition's config (issue #238)", () => {
  it("a league: nothing in the other languages and nothing only the server reads, every other field as it is", () => {
    for (const league of LEAGUES) {
      const client = clientLeague(league) as Record<string, unknown>;
      for (const key of ["simulatorName", "aka", "espn", "espnOnly", "firstParty", "nextSeason"]) assert.equal(key in client, false, `${league.code}.${key}`);
      const { simulatorName: _a, aka: _b, espn: _c, espnOnly: _d, firstParty: _e, nextSeason: _f, ...rest } = league;
      assert.deepEqual(client, rest, league.code);
    }
  });

  it("a cup: the same, and the other seasons' formats and My World's entrants too", () => {
    for (const cup of CUPS) {
      const client = clientCup(cup) as Record<string, unknown>;
      for (const key of ["simulatorName", "aka", "espn", "nextSeason", "formats", "worldEntrants"]) assert.equal(key in client, false, `${cup.code}.${key}`);
      assert.deepEqual(client.rounds, cup.rounds);
      assert.deepEqual(client.feederLeagues, cup.feederLeagues);
    }
  });

  it("a cup's data: the clubs and ratings come back exactly, the rest is the same", () => {
    const cup = CUPS[0]!;
    const data: CupData = {
      teams: [{ id: 1, name: "A FC", shortName: "A", tla: "AFC", crest: "https://x/1.png", slug: "a-fc", page: "/premier-league/team/a-fc" }, { id: 2, name: "B FC", shortName: "B", tla: "BFC" }],
      real: [],
      entrants: { roundOf16: [1, 2] },
      roundDates: { roundOf16: "2027-01-20T19:00:00.000Z" },
      divisions: { 1: "PL" },
      strengths: { 1: { attack: 0.7555525065760929, defence: 1.3235347527753698 }, 2: { attack: 1.1, defence: 0.9 } },
      season: "2026/27",
      seasonKey: "FAC:2026",
      source: "live",
    };
    const client = clientCupData(cup, data);
    assert.equal("source" in client, false);
    assert.equal(JSON.stringify(unpackTeams(client.teams)), JSON.stringify(data.teams));
    assert.equal(JSON.stringify(unpackStrengths(client.strengths)), JSON.stringify(data.strengths));
    assert.deepEqual([client.real, client.entrants, client.roundDates, client.divisions, client.season, client.seasonKey], [data.real, data.entrants, data.roundDates, data.divisions, data.season, data.seasonKey]);
  });
});

describe("ratings packed as lists", () => {
  it("every number exactly (no rounding), the clubs in the same order", () => {
    const strengths = { 7: { attack: 0.1 + 0.2, defence: 1 / 3 }, 3: { attack: 2, defence: 0.5 }, 12: { attack: 1e-9, defence: 123456.789 } };
    const back = unpackStrengths(packStrengths(strengths));
    assert.equal(JSON.stringify(back), JSON.stringify(strengths));
    assert.deepEqual(Object.keys(back), Object.keys(strengths));
  });

  it("a rating that isn't a plain attack/defence pair: the object travels as it is", () => {
    const odd = { 1: { attack: 1, defence: 1, extra: 2 } } as never;
    assert.equal(packStrengths(odd), odd);
    assert.equal(unpackStrengths(odd), odd);
  });

  it("no clubs", () => {
    assert.deepEqual(unpackStrengths(packStrengths({})), {});
  });
});
