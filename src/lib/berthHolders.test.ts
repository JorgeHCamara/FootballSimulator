import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BERTHS, berthConfig, cupQualifiesIn, type BerthConfig } from "../config/berths.ts";
import type { RealCupTie } from "../engine/cup.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { berthHolders, cupFinal, toBerths } from "./berthHolders.ts";

/*
 * Who holds a berth in a season (issue #195): the Copa do Brasil's finalists (from 2026; its winner only before) and
 * the Libertadores champion, from the cached data or the config's override.
 */
const team = (id: number, name: string): Team => ({ id, name, shortName: name, tla: name.slice(0, 3).toUpperCase() });
const PALMEIRAS = team(2029, "Palmeiras");
const GREMIO = team(6273, "Grêmio");
const FLAMENGO = team(819, "Flamengo");
const league = [FLAMENGO, PALMEIRAS, GREMIO, team(1, "Cruzeiro")];
const BSA = BERTHS.BSA!;

let id = 1;
const game = (home: number, away: number, score: [number, number] | null, penalties?: [number, number]): Fixture => ({
  id: id++,
  matchday: 1,
  utcDate: `2026-12-0${id % 9}T20:00:00Z`,
  homeId: home,
  awayId: away,
  result: score ? { home: score[0], away: score[1] } : null,
  ...(penalties ? { penalties: { home: penalties[0], away: penalties[1] } } : {}),
});
const tie = (round: RealCupTie["round"], home: Team, away: Team, ...legs: Fixture[]): RealCupTie => ({ round, homeId: home.id, awayId: away.id, legs });
const final = (score: [number, number] | null, penalties?: [number, number]) => tie("final", PALMEIRAS, GREMIO, game(PALMEIRAS.id, GREMIO.id, score, penalties));
const cup = (real: RealCupTie[], season = "2026") => ({ season, teams: league, real });
const libertadores = (settled: boolean, season = "2026") => ({ season, teams: [PALMEIRAS, team(5, "Racing")], postseason: [game(PALMEIRAS.id, 5, [2, 0])], settled });

describe("berth holders: the Copa do Brasil and the Libertadores (issue #195)", () => {
  it("the Brasileirão's rule by season: the winner only before 2026, both finalists from 2026; only the Brasileirão is on", () => {
    assert.equal(cupQualifiesIn(BSA, 2025), "winner");
    assert.equal(cupQualifiesIn(BSA, 2026), "finalists");
    assert.equal(cupQualifiesIn(BSA, 2031), "finalists");
    assert.ok(berthConfig("BSA"));
    for (const code of ["ARG", "COL", "CHI", "URU", "ECU", "PAR", "PER", "PL"]) assert.equal(berthConfig(code), undefined, code);
  });

  it("2026: both Copa do Brasil finalists and the Libertadores champion (Palmeiras holds two berths)", () => {
    const holders = berthHolders(BSA, 2026, league, { cup: cup([final([1, 0])]), continental: libertadores(true) });
    assert.deepEqual(holders, [
      { teamId: PALMEIRAS.id, reason: "cupWinner" },
      { teamId: GREMIO.id, reason: "cupFinalist" },
      { teamId: PALMEIRAS.id, reason: "continentalChampion" },
    ]);
    assert.deepEqual(toBerths(holders).map((b) => b.kind), ["cup", "cup", "continental"]);
  });

  it("the finalists are known before the final is played (from the final's tie, or both semi-finals decided)", () => {
    assert.deepEqual(berthHolders(BSA, 2026, league, { cup: cup([final(null)]) }), [
      { teamId: PALMEIRAS.id, reason: "cupFinalist" },
      { teamId: GREMIO.id, reason: "cupFinalist" },
    ]);
    const semis = [tie("semiFinals", PALMEIRAS, FLAMENGO, game(PALMEIRAS.id, FLAMENGO.id, [1, 1]), game(FLAMENGO.id, PALMEIRAS.id, [0, 2])), tie("semiFinals", GREMIO, team(1, "Cruzeiro"), game(GREMIO.id, 1, [2, 0]), game(1, GREMIO.id, [1, 0]))];
    assert.deepEqual(cupFinal(semis), { finalists: [PALMEIRAS.id, GREMIO.id] });
    // One semi-final still to play: nothing yet.
    assert.deepEqual(cupFinal([semis[0]!, tie("semiFinals", GREMIO, team(1, "Cruzeiro"), game(GREMIO.id, 1, [2, 0]), game(1, GREMIO.id, null))]), {});
    // A final decided on penalties.
    assert.deepEqual(cupFinal([final([1, 1], [3, 4])]), { finalists: [PALMEIRAS.id, GREMIO.id], winner: GREMIO.id });
  });

  it("before 2026 (the winner-only rule): the winner alone, the runner-up not; nothing until the final is decided", () => {
    assert.deepEqual(berthHolders(BSA, 2025, league, { cup: cup([final([0, 2])], "2025") }), [{ teamId: GREMIO.id, reason: "cupWinner" }]);
    assert.deepEqual(berthHolders(BSA, 2025, league, { cup: cup([final(null)], "2025") }), []);
  });

  it("the Libertadores champion only once its knockout is settled, and only a club of the league", () => {
    assert.deepEqual(berthHolders(BSA, 2026, league, { continental: libertadores(false) }), []);
    const racing = { season: "2026", teams: [PALMEIRAS, team(5, "Racing")], postseason: [game(5, PALMEIRAS.id, [1, 0])], settled: true };
    assert.deepEqual(berthHolders(BSA, 2026, league, { continental: racing }), []);
  });

  it("data from another season is ignored; no data, no berths: the table's own places", () => {
    assert.deepEqual(berthHolders(BSA, 2027, league, { cup: cup([final([1, 0])]), continental: libertadores(true) }), []);
    assert.deepEqual(berthHolders(BSA, 2026, league, {}), []);
  });

  it("the override, by club name, when the data has nothing: accents and case don't matter", () => {
    const withOverride: BerthConfig = { ...BSA, override: { 2026: { cupFinalists: ["palmeiras", "Gremio"], cupWinner: "Palmeiras", continentalChampion: "Palmeiras" } } };
    assert.deepEqual(berthHolders(withOverride, 2026, league, {}), [
      { teamId: PALMEIRAS.id, reason: "cupWinner" },
      { teamId: GREMIO.id, reason: "cupFinalist" },
      { teamId: PALMEIRAS.id, reason: "continentalChampion" },
    ]);
    // The data, once it has them, wins over the override.
    assert.deepEqual(berthHolders({ ...BSA, override: { 2026: { cupFinalists: ["Flamengo", "Cruzeiro"] } } }, 2026, league, { cup: cup([final(null)]) }), [
      { teamId: PALMEIRAS.id, reason: "cupFinalist" },
      { teamId: GREMIO.id, reason: "cupFinalist" },
    ]);
  });

  it("a club whose id differs between the feeds is matched by name", () => {
    const other = { season: "2026", teams: [team(99_029, "Palmeiras"), team(99_273, "Grêmio")], real: [tie("final", team(99_029, "Palmeiras"), team(99_273, "Grêmio"), game(99_029, 99_273, [1, 0]))] };
    assert.deepEqual(berthHolders(BSA, 2026, league, { cup: other }).map((h) => h.teamId), [PALMEIRAS.id, GREMIO.id]);
  });
});
