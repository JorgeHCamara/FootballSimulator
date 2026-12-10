import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getLeagueByCode } from "../config/leagues.ts";
import { computeStandings } from "./standings.ts";
import type { Fixture, ResultMap, Team, Tiebreaker } from "./types.ts";

const team = (id: number, name: string): Team => ({ id, name, shortName: name, tla: name.slice(0, 3) });
const teams = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot"].map((n, i) => team(i + 1, n));

/** Builds fixtures + results from [home, away, homeGoals, awayGoals] tuples. */
function games(list: [number, number, number, number][]): { fixtures: Fixture[]; results: ResultMap } {
  const fixtures: Fixture[] = [];
  const results: ResultMap = {};
  list.forEach(([homeId, awayId, home, away], i) => {
    const id = i + 1;
    fixtures.push({ id, matchday: i + 1, utcDate: `2025-08-${String(i + 1).padStart(2, "0")}`, homeId, awayId, result: null });
    results[id] = { home, away };
  });
  return { fixtures, results };
}

const tiebreakers = (code: string): readonly Tiebreaker[] => getLeagueByCode(code)!.tiebreakers;
const order = (rows: { teamId: number }[]) => rows.map((r) => r.teamId);

describe("computeStandings", () => {
  it("counts matches against clubs outside the table (MLS conferences)", () => {
    // Alpha and Bravo are East; Charlie is West.
    const { fixtures, results } = games([
      [1, 3, 2, 0],
      [3, 2, 1, 1],
      [1, 2, 0, 1],
    ]);
    const east = computeStandings([teams[0]!, teams[1]!], fixtures, results, { tiebreakers: tiebreakers("MLS") });
    assert.deepEqual(
      east.map((r) => [r.teamId, r.played, r.points]),
      [[2, 2, 4], [1, 2, 3]],
    );
  });

  // Alpha and Bravo finish level on 6 points. Alpha has the better goal
  // difference, Bravo won the head-to-head.
  const levelOnPoints = games([
    [2, 1, 1, 0],
    [1, 3, 5, 0],
    [1, 4, 1, 0],
    [2, 3, 1, 0],
  ]);

  it("tallies a basic table", () => {
    const rows = computeStandings(teams, levelOnPoints.fixtures, levelOnPoints.results, { tiebreakers: tiebreakers("PL") });
    const alpha = rows.find((r) => r.teamId === 1)!;
    assert.deepEqual(
      { p: alpha.played, w: alpha.won, d: alpha.drawn, l: alpha.lost, gf: alpha.goalsFor, ga: alpha.goalsAgainst, gd: alpha.goalDifference, pts: alpha.points },
      { p: 3, w: 2, d: 0, l: 1, gf: 6, ga: 1, gd: 5, pts: 6 },
    );
    assert.equal(rows.length, teams.length);
    assert.deepEqual(rows.map((r) => r.position), [1, 2, 3, 4, 5, 6]);
  });

  it("Premier League ranks goal difference before head-to-head", () => {
    const rows = computeStandings(teams, levelOnPoints.fixtures, levelOnPoints.results, { tiebreakers: tiebreakers("PL") });
    assert.deepEqual(order(rows).slice(0, 2), [1, 2]);
  });

  it("La Liga and Serie A rank head-to-head before goal difference", () => {
    for (const code of ["PD", "SA"]) {
      const rows = computeStandings(teams, levelOnPoints.fixtures, levelOnPoints.results, { tiebreakers: tiebreakers(code) });
      assert.deepEqual(order(rows).slice(0, 2), [2, 1], code);
    }
  });

  it("Brasileirão ranks number of wins before goal difference", () => {
    // Alpha: 2W 1L (6 pts, GD +1). Bravo: 1W 3D (6 pts, GD +5).
    const { fixtures, results } = games([
      [1, 3, 1, 0],
      [1, 4, 1, 0],
      [5, 1, 1, 0],
      [2, 6, 5, 0],
      [2, 3, 0, 0],
      [2, 4, 0, 0],
      [2, 5, 0, 0],
    ]);
    const bsa = computeStandings(teams, fixtures, results, { tiebreakers: tiebreakers("BSA") });
    const pl = computeStandings(teams, fixtures, results, { tiebreakers: tiebreakers("PL") });
    assert.deepEqual(order(bsa).slice(0, 2), [1, 2]);
    assert.deepEqual(order(pl).slice(0, 2), [2, 1]);
  });

  it("recomputes head-to-head as a mini-league among the tied teams only", () => {
    // Alpha, Bravo, Charlie each beat one another in a cycle (3 pts each in the
    // mini-league); Charlie's wins are by more goals so it tops the H2H goal difference.
    const { fixtures, results } = games([
      [1, 2, 1, 0],
      [2, 3, 1, 0],
      [3, 1, 3, 0],
      [1, 4, 1, 0],
      [2, 4, 1, 0],
      [3, 4, 1, 0],
    ]);
    const rows = computeStandings(teams, fixtures, results, { tiebreakers: tiebreakers("SA") });
    // All three on 6 points and 3 H2H points; H2H GD: Charlie +2, Bravo 0, Alpha -2.
    assert.deepEqual(order(rows).slice(0, 3), [3, 2, 1]);
  });

  it("applies points deductions", () => {
    const rows = computeStandings(teams, levelOnPoints.fixtures, levelOnPoints.results, {
      tiebreakers: tiebreakers("PL"),
      deductions: { 1: 4 },
    });
    assert.equal(rows.find((r) => r.teamId === 1)!.points, 2);
    assert.equal(rows[0]!.teamId, 2);
  });

  it("falls back to alphabetical order when teams are fully level", () => {
    const rows = computeStandings(teams, [], {}, { tiebreakers: tiebreakers("PL") });
    assert.deepEqual(rows.map((r) => r.teamId), [1, 2, 3, 4, 5, 6]);
    assert.ok(rows.every((r) => r.points === 0 && r.played === 0));
  });

  it("builds form in chronological order, most recent last, capped at 5", () => {
    const { fixtures, results } = games([
      [1, 2, 1, 0],
      [3, 1, 2, 2],
      [1, 4, 0, 1],
      [5, 1, 0, 3],
      [1, 6, 2, 0],
      [2, 1, 0, 0],
    ]);
    const rows = computeStandings(teams, fixtures, results, { tiebreakers: tiebreakers("PL") });
    assert.deepEqual(rows.find((r) => r.teamId === 1)!.form, ["D", "L", "W", "W", "D"]);
  });

  /** Fixtures from [matchday, kick-off day in December, home, away, score or null]: Alpha (1) is the club followed. */
  function dated(list: [number, number, number, number, [number, number] | null][]) {
    const fixtures: Fixture[] = [];
    const results: ResultMap = {};
    list.forEach(([matchday, day, homeId, awayId, score], i) => {
      const id = i + 1;
      fixtures.push({ id, matchday, utcDate: `2026-12-${String(day).padStart(2, "0")}T20:00:00Z`, homeId, awayId, result: null });
      if (score) results[id] = { home: score[0], away: score[1] };
    });
    return { fixtures, results };
  }
  const formOf = (fixtures: Fixture[], results: ResultMap, id = 1) =>
    computeStandings(teams, fixtures, results, { tiebreakers: tiebreakers("PL") }).find((r) => r.teamId === id)!.form;

  it("orders the form by kick-off, not matchday: a moved game played later is the latest (Rayo 0-5 Athletic, round 8 on Dec 9)", () => {
    const { fixtures, results } = dated([
      [8, 9, 2, 1, [0, 5]], // round 8, moved to Dec 9: Alpha wins away, its latest game
      [10, 1, 1, 3, [1, 1]],
      [11, 2, 4, 1, [2, 0]],
      [12, 3, 1, 5, [3, 1]],
      [13, 4, 6, 1, [1, 1]],
      [14, 5, 1, 3, [0, 1]],
    ]);
    // By kick-off: D (Dec 1), L (2), W (3), D (4), L (5), W (9): the last five end with the moved win.
    assert.deepEqual(formOf(fixtures, results), ["L", "W", "D", "L", "W"]);
    // Bravo, beaten at home in it, has it last too.
    assert.equal(formOf(fixtures, results, 2).at(-1), "L");
  });

  it("two games out of round order: the Dec 2 win (matchday 23) comes before the Dec 6 draw (matchday 15)", () => {
    const { fixtures, results } = dated([
      [12, 1, 1, 2, [2, 0]],
      [13, 3, 3, 1, [2, 1]],
      [14, 4, 1, 4, [1, 0]],
      [23, 2, 5, 1, [0, 4]], // moved forward: played Dec 2
      [15, 6, 6, 1, [1, 1]],
    ]);
    assert.deepEqual(formOf(fixtures, results), ["W", "W", "L", "W", "D"]);
  });

  it("records home and away wins, losses and draws from the club's side", () => {
    const { fixtures, results } = dated([
      [1, 1, 1, 2, [2, 0]], // home win
      [2, 2, 3, 1, [0, 1]], // away win
      [3, 3, 1, 4, [0, 2]], // home loss
      [4, 4, 5, 1, [3, 1]], // away loss
      [5, 5, 6, 1, [2, 2]], // away draw
    ]);
    assert.deepEqual(formOf(fixtures, results), ["W", "W", "L", "L", "D"]);
    assert.deepEqual(formOf(fixtures, results, 5), ["W"]);
  });

  it("skips games with no result (unplayed, postponed): they aren't draws", () => {
    const { fixtures, results } = dated([
      [1, 1, 1, 2, [1, 0]],
      [2, 2, 3, 1, null], // postponed
      [3, 3, 1, 4, [0, 0]],
      [4, 10, 5, 1, null], // still to play
    ]);
    assert.deepEqual(formOf(fixtures, results), ["W", "D"]);
    assert.deepEqual(formOf(fixtures, results, 3), [], "a club whose only game is unplayed has no form");
  });

  it("fewer than five played games: only those; more: exactly the last five", () => {
    const two = dated([
      [1, 1, 1, 2, [1, 0]],
      [2, 2, 1, 3, [0, 1]],
    ]);
    assert.deepEqual(formOf(two.fixtures, two.results), ["W", "L"]);
    const seven = dated([
      [1, 1, 1, 2, [0, 1]],
      [2, 2, 1, 3, [0, 1]],
      [3, 3, 1, 4, [1, 0]],
      [4, 4, 1, 5, [1, 1]],
      [5, 5, 1, 6, [1, 0]],
      [6, 6, 2, 1, [0, 0]],
      [7, 7, 3, 1, [2, 0]],
    ]);
    assert.deepEqual(formOf(seven.fixtures, seven.results), ["W", "D", "W", "D", "L"]);
  });
});

describe("a split league (Scotland)", () => {
  // Four clubs; after round 1 the top two and bottom two play within their halves.
  const teams = [1, 2, 3, 4].map((id) => ({ id, name: `T${id}`, shortName: `T${id}`, tla: `T${id}` }));
  const fixtures = [
    { id: 1, matchday: 1, utcDate: "2026-01-01", homeId: 1, awayId: 3, result: null },
    { id: 2, matchday: 1, utcDate: "2026-01-01", homeId: 2, awayId: 4, result: null },
    { id: 3, matchday: 2, utcDate: "2026-02-01", homeId: 3, awayId: 4, result: null },
    { id: 4, matchday: 2, utcDate: "2026-02-01", homeId: 1, awayId: 2, result: null },
    { id: 5, matchday: 3, utcDate: "2026-03-01", homeId: 3, awayId: 4, result: null },
  ];
  // Round 1: 1 and 2 win (top half). Then 3 wins twice in the bottom half: 6 points, more than 2's 3.
  const results = { 1: { home: 1, away: 0 }, 2: { home: 1, away: 0 }, 3: { home: 1, away: 0 }, 4: { home: 1, away: 0 }, 5: { home: 1, away: 0 } };
  const split = { afterRound: 1, groups: [{ size: 2 }, { size: 2 }] };

  it("keeps the top half above the bottom half after the split", () => {
    const plain = computeStandings(teams, fixtures, results, { tiebreakers: ["points"] });
    assert.deepEqual(plain.map((r) => r.teamId), [1, 3, 2, 4], "on points alone, 3 would be 2nd");
    const withSplit = computeStandings(teams, fixtures, results, { tiebreakers: ["points"], split });
    assert.deepEqual(withSplit.map((r) => r.teamId), [1, 2, 3, 4]);
    assert.deepEqual(withSplit.map((r) => r.position), [1, 2, 3, 4]);
  });

  it("is a plain table until the first phase is complete", () => {
    const open = { ...results, 2: undefined } as unknown as typeof results;
    delete (open as Record<number, unknown>)[2];
    const table = computeStandings(teams, fixtures, open, { tiebreakers: ["points"], split });
    const plain = computeStandings(teams, fixtures, open, { tiebreakers: ["points"] });
    assert.deepEqual(table.map((r) => r.teamId), plain.map((r) => r.teamId));
  });
});
