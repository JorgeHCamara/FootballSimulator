import "./asyncLocalStorageShim.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getCupBySlug } from "../config/cups.ts";
import { getLeagueBySlug } from "../config/leagues.ts";
import type { RealCupTie } from "../engine/cup.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { byKickoff, continentalGames, cupGames, otherCompetitions, sharesEspnIds } from "./clubCompetitions.ts";
import { sampleLeague } from "./sampleLeague.ts";

// The FIFA Intercontinental Cup 2026 as ESPN has it on 10 December (#269): the play-off and the second round played,
// the Challenger Cup (ESPN's "playoff") between Palmeiras and Mamelodi Sundowns on the 12th, the final PSG against
// "TBD Away" (a game the parser leaves out of the draw: no known opponent).
const icc = getCupBySlug("fifa-intercontinental-cup")!;
const [AL_AHLI, AUCKLAND, SUNDOWNS, PALMEIRAS, TOLUCA, PSG] = [8346, 22344, 7084, 2029, 223, 160];
const team = (id: number, name: string, crest?: string): Team => ({ id, name, shortName: name, tla: name.slice(0, 3).toUpperCase(), ...(crest ? { crest } : {}) });
const game = (id: number, utcDate: string, homeId: number, awayId: number, result: Fixture["result"] = null): Fixture => ({ id, matchday: 1, utcDate, homeId, awayId, result });
const real: RealCupTie[] = [
  { round: "firstRound", homeId: AL_AHLI, awayId: AUCKLAND, legs: [game(1, "2026-12-03T15:00Z", AL_AHLI, AUCKLAND, { home: 2, away: 0 })] },
  { round: "secondRound", homeId: SUNDOWNS, awayId: AL_AHLI, legs: [game(2, "2026-12-06T15:00Z", SUNDOWNS, AL_AHLI, { home: 1, away: 0 })] },
  { round: "secondRound", homeId: PALMEIRAS, awayId: TOLUCA, legs: [game(3, "2026-12-07T15:00Z", PALMEIRAS, TOLUCA, { home: 2, away: 1 })] },
  { round: "thirdRound", homeId: PALMEIRAS, awayId: SUNDOWNS, legs: [game(4, "2026-12-12T17:00:00Z", PALMEIRAS, SUNDOWNS)] },
];
const draw = {
  year: 2026,
  real,
  teams: [team(AL_AHLI, "Al Ahli"), team(AUCKLAND, "Auckland FC"), team(SUNDOWNS, "M Sundowns", "https://a.espncdn.com/i/teamlogos/soccer/500/7084.png"), team(PALMEIRAS, "Palmeiras"), team(TOLUCA, "Toluca"), team(PSG, "PSG")],
  venues: { 4: "Jassim bin Hamad Stadium" },
};
const NOW = Date.parse("2026-12-10T12:00:00Z");

describe("a club's games in the other competitions (#269)", () => {
  it("Palmeiras: the Challenger Cup against Mamelodi Sundowns, on 12 December at Jassim bin Hamad Stadium", () => {
    const games = cupGames(PALMEIRAS, icc, draw, NOW);
    assert.equal(games.length, 1);
    const [g] = games;
    assert.equal(g!.code, "ICC");
    assert.equal(g!.name, "FIFA Intercontinental Cup");
    assert.equal(g!.kind, "fifa");
    assert.deepEqual(g!.stage, { tie: "challengerCup" });
    assert.equal(g!.fixture.utcDate, "2026-12-12T17:00:00Z");
    assert.equal(g!.home, true);
    assert.equal(g!.neutral, true);
    assert.equal(g!.venue, "Jassim bin Hamad Stadium");
    // Mamelodi Sundowns keeps its badge, as on the cup's page.
    assert.equal(g!.opponent.id, SUNDOWNS);
    assert.ok(g!.opponent.crest);
    // Sundowns' own (no club page here) is the same game, the other way round.
    assert.equal(cupGames(SUNDOWNS, icc, draw, NOW)[0]?.home, false);
  });

  it("only real games still to play, with both clubs known: no simulated draw, no TBD side, nothing played", () => {
    assert.deepEqual(cupGames(PSG, icc, draw, NOW), [], "PSG's final waits for the Challenger Cup");
    assert.deepEqual(cupGames(TOLUCA, icc, draw, NOW), [], "out, nothing left");
    // Once the Challenger Cup has kicked off (three hours on) or has its result, it's gone.
    assert.deepEqual(cupGames(PALMEIRAS, icc, draw, Date.parse("2026-12-12T20:30:00Z")), []);
    const played = { ...draw, real: real.map((t) => (t.round === "thirdRound" ? { ...t, legs: [{ ...t.legs[0]!, result: { home: 1, away: 0 } }] } : t)) };
    assert.deepEqual(cupGames(PALMEIRAS, icc, played, NOW), []);
    // An opponent the draw doesn't name: left out rather than shown as "TBD".
    assert.deepEqual(cupGames(PALMEIRAS, icc, { ...draw, teams: draw.teams.filter((t) => t.id !== SUNDOWNS) }, NOW), []);
    // The final once both sides are known: its round, at the round's own ground (no venue from the feed yet).
    const final = { ...draw, real: [...real, { round: "final" as const, homeId: PSG, awayId: PALMEIRAS, legs: [game(5, "2026-12-17T17:00Z", PSG, PALMEIRAS)] }] };
    assert.deepEqual(
      cupGames(PSG, icc, final, NOW).map((g) => [g.stage, g.venue, g.opponent.id]),
      [[{ round: "final" }, "Ahmad bin Ali Stadium", PALMEIRAS]],
    );
  });

  it("a continental competition: its league phase by matchday, its knockout games by competition alone", () => {
    const ucl = getLeagueBySlug("champions-league")!;
    const teams = [team(1, "Arsenal"), team(2, "Inter"), team(3, "Ajax")];
    const games = continentalGames(1, ucl, { teams, fixtures: [{ ...game(10, "2027-01-20T20:00Z", 1, 2), matchday: 7 }, game(11, "2026-10-01T20:00Z", 1, 3, { home: 1, away: 1 })], postseason: [game(12, "2027-02-17T20:00Z", 3, 1)], venues: { 10: "Emirates Stadium" } }, NOW);
    assert.deepEqual(
      games.map((g) => [g.code, g.fixture.id, g.home, g.stage, g.venue]),
      [
        ["UCL", 10, true, { matchday: 7 }, "Emirates Stadium"],
        ["UCL", 12, false, undefined, undefined],
      ],
    );
    assert.equal(games[0]!.kind, "continental");
  });

  it("reads only the competitions a club could be in: its country's cups, its continent's, FIFA's", () => {
    const names = (slug: string) => {
      const { cups, continental } = otherCompetitions(getLeagueBySlug(slug)!);
      return [cups.map((c) => c.code), continental.map((c) => c.code)];
    };
    assert.deepEqual(names("brasileirao"), [["CDB", "ICC"], ["LIB", "SUD"]]);
    assert.deepEqual(names("premier-league"), [["FAC", "EFC", "ICC"], ["UCL", "UEL", "UECL"]]);
    assert.deepEqual(names("liga-mx"), [["ICC"], []]);
  });

  it("matches by id only when the league numbers its clubs as ESPN does", () => {
    assert.equal(sharesEspnIds({ source: "live", provider: "espn" }), "espn");
    assert.equal(sharesEspnIds({ source: "live", provider: "football-data" }), undefined, "football-data.org's ids aren't ESPN's");
    assert.equal(sharesEspnIds({ source: "live", provider: "first-party" }), undefined);
    assert.equal(sharesEspnIds({ source: "sample" }), "sample");
  });

  it("every competition's games, soonest first, the league's first at the same kick-off; none at all, the empty state", () => {
    const league = [{ utcDate: "2026-12-13T19:00Z", id: "BSA 38" }, { utcDate: "2026-12-06T19:00Z", id: "BSA 37" }];
    const cup = [{ utcDate: "2026-12-12T17:00Z", id: "ICC" }, { utcDate: "2026-12-13T19:00Z", id: "CDB" }];
    assert.deepEqual(byKickoff(league, cup).map((g) => g.id), ["BSA 37", "ICC", "BSA 38", "CDB"]);
    assert.deepEqual(byKickoff([], []), []);
  });

  it("the sample data agrees with itself: Palmeiras's id in the sample Brasileirão, its league's games league-only", () => {
    const bsa = getLeagueBySlug("brasileirao")!;
    const { teams, fixtures } = sampleLeague(bsa);
    assert.equal(teams.filter((t) => t.id === PALMEIRAS).length, 1);
    // The league-only list the planner reads: the Brasileirão's games, none of the cup's.
    assert.ok(fixtures.some((f) => f.homeId === PALMEIRAS || f.awayId === PALMEIRAS));
    assert.ok(fixtures.every((f) => f.id < 900_000));
  });
});

describe("clubOtherGames: the club page's loader (#269)", () => {
  it("with the sample data, Palmeiras gets the Intercontinental Cup's Challenger Cup and no other cup's games", async () => {
    process.env.FOOTSIMU_SAMPLE_DATA = "1";
    try {
      const { clubOtherGames } = await import("./clubPage.ts");
      const bsa = getLeagueBySlug("brasileirao")!;
      const data = { ...sampleLeague(bsa), season: "2026", seasonKey: "BSA:sample", source: "sample" as const };
      const games = await clubOtherGames(bsa, data, { id: PALMEIRAS });
      assert.deepEqual(games.map((g) => [g.code, g.stage, g.opponent.id]), [["ICC", { tie: "challengerCup" }, SUNDOWNS]]);
      // Another sample club (numbered 1, 2, 3... like every sample cup's): nothing, not a made-up cup's game.
      assert.deepEqual(await clubOtherGames(bsa, data, { id: data.teams.find((t) => t.id !== PALMEIRAS)!.id }), []);
      // A league read from football-data.org: no match by id at all.
      assert.deepEqual(await clubOtherGames(bsa, { ...data, source: "live", provider: "football-data" }, { id: PALMEIRAS }), []);
    } finally {
      delete process.env.FOOTSIMU_SAMPLE_DATA;
    }
  });
});
