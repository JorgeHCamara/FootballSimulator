import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CUPS, fixedClubs, undrawnRound } from "../config/cups.ts";
import { espnTeams, type EspnEvent } from "../lib/espn.ts";
import { sampleCup } from "../lib/sampleLeague.ts";
import { buildCup, clubsAlive, cupGameId, cupShootoutId, cupWinner, fixedRoundTies, simulateCup, tieWinner, type RealCupTie } from "./cup.ts";
import { cupModelFor, tierStrength } from "./cupModel.ts";
import { runCupMonteCarlo } from "./cupMontecarlo.ts";
import { createRng } from "./rng.ts";
import type { Fixture, TeamId } from "./types.ts";

// The FIFA Intercontinental Cup 2026 (issue #265): six clubs on a fixed, uneven bracket, entering in different rounds.
const icc = CUPS.find((c) => c.code === "ICC")!;
const AL_AHLI = 8346;
const AUCKLAND = 22344;
const SUNDOWNS = 7084;
const PALMEIRAS = 2029;
const TOLUCA = 223;
const PSG = 160;

const game = (id: number, utcDate: string, homeId: TeamId, awayId: TeamId, result: Fixture["result"] = null): Fixture => ({ id, matchday: 1, utcDate, homeId, awayId, result, neutral: true });
const tie = (round: RealCupTie["round"], f: Fixture): RealCupTie => ({ round, homeId: f.homeId, awayId: f.awayId, legs: [f] });

// ESPN's draw on 10 Dec 2026: three games played, the Challenger Cup scheduled, the final "PSG v TBD" (skipped by the parser).
const playoff = game(401931575, "2026-12-12T17:00Z", PALMEIRAS, SUNDOWNS);
const REAL: RealCupTie[] = [
  tie("firstRound", game(401909659, "2026-08-26T18:00Z", AL_AHLI, AUCKLAND, { home: 1, away: 0 })),
  // ESPN lists the Derby of the Americas after the AAP Cup by date, but by id first: the slots don't follow the feed's order.
  tie("secondRound", game(401931552, "2026-12-09T17:00Z", PALMEIRAS, TOLUCA, { home: 2, away: 1 })),
  tie("secondRound", game(401913270, "2026-09-19T13:00Z", SUNDOWNS, AL_AHLI, { home: 2, away: 1 })),
  tie("thirdRound", playoff),
];
const options = { entrants: { final: [PSG] }, drawSalt: 0, roundDates: { final: "2026-12-16T16:00Z" } };
const strengths = new Map<TeamId, ReturnType<typeof tierStrength>>([
  [PSG, tierStrength(0.6)],
  [PALMEIRAS, tierStrength(0.9)],
  [TOLUCA, tierStrength(1.4)],
  [AL_AHLI, tierStrength(1.6)],
]);
const model = cupModelFor(strengths, [PSG, PALMEIRAS, TOLUCA, AL_AHLI, SUNDOWNS, AUCKLAND], icc.outsiderTier);

describe("FIFA Intercontinental Cup: config", () => {
  it("is a FIFA cup with four fixed rounds, single games at neutral grounds, extra time then penalties", () => {
    assert.equal(icc.country, "FIFA");
    assert.equal(icc.flag, "fifa");
    assert.equal(icc.espn.slug, "fifa.intercontinental_cup");
    assert.deepEqual(icc.rounds.map((r) => [r.espnSlug, r.ties]), [["first-round", 1], ["second-round", 2], ["playoff", 1], ["final", 1]]);
    for (const round of icc.rounds) {
      assert.equal(round.fixedTies?.length, round.ties, `${round.key}: a fixed tie per tie`);
      assert.ok(round.neutral && round.noExtraTime === false && round.legs === undefined && undrawnRound(round));
    }
    assert.equal(icc.noPastWinnersPage, true);
    assert.equal(icc.noDivisionTags, true);
    assert.equal(icc.feederTiers?.length, icc.feederLeagues.length);
  });

  it("names each club once, in the round it enters: PSG only in the final", () => {
    assert.deepEqual(icc.rounds.map(fixedClubs), [[AL_AHLI, AUCKLAND], [SUNDOWNS, PALMEIRAS, TOLUCA], [], [PSG]]);
  });

  it("leaves the other cups' rounds without fixed ties", () => {
    for (const cup of CUPS.filter((c) => c.code !== "ICC")) assert.ok(cup.rounds.every((r) => r.fixedTies === undefined && !r.bracket === !undrawnRound(r)), cup.code);
  });
});

describe("FIFA Intercontinental Cup: the fixed bracket", () => {
  it("puts each real tie in its fixed slot, whatever the feed's order", () => {
    const rounds = buildCup(icc, REAL, {}, options);
    assert.deepEqual(rounds.map((r) => r.drawn), ["real", "real", "real", "pending"]);
    // Slot 0 of the second round is the AAP Cup (Sundowns v the play-off winner), slot 1 the Derby of the Americas.
    assert.deepEqual(rounds[1]!.ties.map((t) => [t.index, t.homeId, t.awayId]), [[0, SUNDOWNS, AL_AHLI], [1, PALMEIRAS, TOLUCA]]);
    assert.deepEqual(rounds[1]!.ties.map((t) => icc.rounds[1]!.fixedTies![t.index]!.name), ["aapCup", "derbyAmericas"]);
    assert.deepEqual(rounds[2]!.ties.map((t) => [t.homeId, t.awayId, t.real]), [[PALMEIRAS, SUNDOWNS, true]]);
  });

  it("waits for the Challenger Cup, then plays the final as PSG v its winner", () => {
    const waiting = buildCup(icc, REAL, {}, options);
    assert.equal(waiting[3]!.drawn, "pending");
    assert.deepEqual(waiting[3]!.ties, []);
    // Sundowns win the Challenger Cup on penalties.
    const results = { [cupGameId(2, 0)]: { home: 1, away: 1 }, [cupShootoutId(2, 0)]: { home: 3, away: 4 } };
    const rounds = buildCup(icc, REAL, results, options);
    assert.equal(tieWinner(rounds[2]!.ties[0]!, results), SUNDOWNS);
    const final = rounds[3]!;
    assert.equal(final.drawn, "determined");
    assert.deepEqual([final.ties[0]!.homeId, final.ties[0]!.awayId], [PSG, SUNDOWNS]);
    assert.equal(final.ties[0]!.game.neutral, true);
    assert.equal(final.ties[0]!.game.utcDate, "2026-12-16T16:00Z", "the real kick-off, from ESPN's TBD game");
  });

  it("builds a round as soon as its sides are known: the derby before the AAP Cup play-off is played", () => {
    const early = [tie("firstRound", game(1, "2026-08-26T18:00Z", AL_AHLI, AUCKLAND))];
    const entrants = { secondRound: [SUNDOWNS, PALMEIRAS, TOLUCA], final: [PSG] };
    const rounds = buildCup(icc, early, {}, { ...options, entrants });
    assert.equal(rounds[1]!.drawn, "pending", "the AAP Cup waits for the play-off's winner");
    const slots = fixedRoundTies(icc.rounds[1]!, [], [null]);
    assert.deepEqual(slots, [{ home: SUNDOWNS, away: null }, { home: PALMEIRAS, away: TOLUCA }]);
    // Once Auckland win the play-off, both ties are known and simulated, no draw.
    const played = buildCup(icc, early, { [cupGameId(0, 0)]: { home: 0, away: 2 } }, { ...options, entrants });
    assert.equal(played[1]!.drawn, "determined");
    assert.deepEqual(played[1]!.ties.map((t) => [t.homeId, t.awayId]), [[SUNDOWNS, AUCKLAND], [PALMEIRAS, TOLUCA]]);
  });

  it("simulates to a winner, PSG reaching only the final", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const results = simulateCup(icc, REAL, {}, model, createRng(seed), options);
      const rounds = buildCup(icc, REAL, results, options);
      const winner = cupWinner(rounds, results);
      assert.ok(winner === PSG || winner === PALMEIRAS || winner === SUNDOWNS, `seed ${seed}: ${winner}`);
      assert.ok(rounds.slice(0, 3).every((r) => r.ties.every((t) => t.homeId !== PSG && t.awayId !== PSG)));
      assert.equal(rounds[3]!.ties[0]!.homeId, PSG);
    }
  });

  it("counts PSG among the clubs still in, as a later entrant", () => {
    const alive = clubsAlive(buildCup(icc, REAL, {}, options), {}, [PSG]);
    assert.deepEqual([...alive].sort((a, b) => a - b), [PSG]);
  });
});

describe("FIFA Intercontinental Cup: Monte Carlo", () => {
  it("plays the fixed ties every run: Palmeiras or Sundowns meet PSG in the final", () => {
    const fixedStrengths = Object.fromEntries(strengths);
    const result = runCupMonteCarlo({ config: icc, real: REAL, fixed: {}, strengths: fixedStrengths, options: { entrants: { final: [PSG] } }, iterations: 2000, seed: 7 });
    assert.equal(result.reached[PSG]![3], 2000, "PSG are in every final");
    assert.equal(result.reached[PSG]![2], 0, "and in no earlier round");
    assert.equal((result.reached[PALMEIRAS]![3] ?? 0) + (result.reached[SUNDOWNS]![3] ?? 0), 2000);
    assert.equal(result.reached[TOLUCA]?.[3] ?? 0, 0, "Toluca are out");
    const wins = Object.values(result.won).reduce((a, b) => a + b, 0);
    assert.equal(wins, 2000);
    assert.ok(result.won[PSG]! > result.won[SUNDOWNS]!, "the favourites win more often");
  });

  it("follows a predicted Challenger Cup into the final", () => {
    const fixed = { [cupGameId(2, 0)]: { home: 2, away: 0 } };
    const result = runCupMonteCarlo({ config: icc, real: REAL, fixed, strengths: Object.fromEntries(strengths), options: { entrants: { final: [PSG] } }, iterations: 500, seed: 3 });
    assert.equal(result.reached[PALMEIRAS]![3], 500);
    assert.equal(result.reached[SUNDOWNS]?.[3] ?? 0, 0);
  });
});

describe("FIFA Intercontinental Cup: ESPN's TBD final", () => {
  const competitor = (homeAway: "home" | "away", id: string, displayName: string) => ({ homeAway, team: { id, displayName, shortDisplayName: displayName, abbreviation: displayName.slice(0, 3).toUpperCase() } });
  const final = {
    id: "401931554",
    date: "2026-12-16T16:00Z",
    status: { type: { completed: false, state: "pre" } },
    competitions: [{ competitors: [competitor("home", String(PSG), "Paris Saint-Germain"), competitor("away", "131554", "TBD Away")] }],
  } as unknown as EspnEvent;

  it("keeps the named club of a game against a TBD side, only when asked", () => {
    assert.deepEqual(espnTeams([final]), [], "the leagues' games skip it, as before");
    assert.deepEqual(espnTeams([final], { knownSides: true }).map((t) => [t.id, t.name]), [[PSG, "Paris Saint-Germain"]]);
  });
});

describe("FIFA Intercontinental Cup: sample data", () => {
  it("uses the fixed clubs' ids, as December has it: two rounds played, the Challenger Cup to come, PSG waiting", () => {
    const data = sampleCup(icc);
    assert.deepEqual(
      data.real.map((t) => [t.round, t.homeId, t.awayId, t.legs[0]!.result !== null]),
      [
        ["firstRound", AL_AHLI, AUCKLAND, true],
        ["secondRound", SUNDOWNS, data.real[1]!.awayId, true],
        ["secondRound", PALMEIRAS, TOLUCA, true],
        ["thirdRound", PALMEIRAS, SUNDOWNS, false],
      ],
    );
    assert.ok([AL_AHLI, AUCKLAND].includes(data.real[1]!.awayId), "the play-off's winner");
    assert.ok(Date.parse(data.real[3]!.legs[0]!.utcDate) > Date.now(), "the Challenger Cup still to come");
    assert.deepEqual(data.entrants, { secondRound: [], thirdRound: [], final: [PSG] });
    const rounds = buildCup(icc, data.real, {}, { entrants: data.entrants, drawSalt: 0, roundDates: data.roundDates });
    assert.deepEqual(rounds.map((r) => r.drawn), ["real", "real", "real", "pending"]);
    // The clubs of leagues on the site are in them, under the same ids (#269): Palmeiras in the sample Brasileirão.
    assert.equal(data.divisions[PALMEIRAS], "BSA");
    assert.equal(data.divisions[PSG], "FL1");
    assert.equal(data.divisions[SUNDOWNS], undefined);
    for (const id of [AL_AHLI, AUCKLAND, SUNDOWNS, PALMEIRAS, TOLUCA, PSG]) assert.ok(data.teams.some((t) => t.id === id), `team ${id}`);
  });
});
