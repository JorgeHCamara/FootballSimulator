import assert from "node:assert/strict";
import { test } from "node:test";
import type { CareerSetup } from "./game.ts";
import { tournament, tournamentStage } from "./tournaments.ts";

function setup(country: string, seed: number, position: CareerSetup["position"] = "ST"): CareerSetup {
  return { name: "", number: 9, foot: "right", country, position, speed: "intense", seed };
}

test("international draw requires qualification and reveals only the three group opponents", () => {
  assert.equal(tournamentStage(setup("Luxembourg", 1), 20, 91, 0), undefined);
  assert.equal(tournamentStage(setup("England", 3), 21, 91, 0), undefined);
  const draw = tournamentStage(setup("England", 3), 20, 91, 0)!;
  assert.equal(draw.team, "EN");
  assert.equal(draw.group, "E");
  assert.deepEqual(draw.fixtures, ["PE", "CI", "BH"].map(opponent => ({ opponent, round: 0 })));
  assert.deepEqual(draw.bracket, []);
  assert.deepEqual(draw.record, { cup: "world", year: 2030, games: [], winner: "", won: false,
    apps: 0, goals: 0, assists: 0, cleanSheets: 0 });
  assert.ok(draw.table.every(t => !t.played && !t.pts && !t.goals && !t.gd));
});

test("each matchday advances all four teams together, including a team in a lower pot", () => {
  for (const country of ["England", "Canada", "New Zealand"]) {
    const player = setup(country, 1);
    for (let played = 1; played <= 3; played++) {
      const { table, team, record } = tournamentStage(player, 20, 91, played)!;
      assert.ok(table.every(row => row.played === played));
      assert.equal(table.reduce((sum, row) => sum + row.gd, 0), 0);
      const ours = table.find(row => row.code === team)!;
      assert.equal(ours.pts, record.games.reduce((pts, g) => pts + (g.gf > g.ga ? 3 : g.gf === g.ga ? 1 : 0), 0));
      assert.equal(ours.gd, record.games.reduce((gd, g) => gd + g.gf - g.ga, 0));
      assert.equal(ours.goals, record.games.reduce((gf, g) => gf + g.gf, 0));
    }
  }
});

test("a third-place finish can advance or eliminate the team on the final group matchday", () => {
  for (const [country, age, through, out] of [["England", 20, 9, 48], ["Germany", 18, 6, 30]] as const) {
    for (const seed of [through, out]) {
      const stage = tournamentStage(setup(country, seed), age, 91, 3)!;
      assert.equal(stage.table[2]!.code, stage.team);
      assert.equal(stage.done, seed === out);
      assert.equal(stage.fixtures.length, seed === out ? 3 : 4);
      assert.equal(stage.bracket.every(m => !m.winner), seed === through);
      assert.equal(!!stage.record.winner, stage.done);
    }
  }
});

test("stepping through every format agrees with fast-forward without leaking later rounds or personal stats", () => {
  for (const [country, age, seed, draw] of [
    ["England", 20, 3, 32], ["Germany", 18, 38, 16], ["Brazil", 18, 11, 8], ["Canada", 17, 11, 8],
    ["Japan", 17, 3, 16], ["Morocco", 17, 2, 16], ["New Zealand", 18, 6, 4],
  ] as const) {
    const player = setup(country, seed);
    const expected = tournament(player, age, 91, true)!;
    assert.ok(expected.won, country);
    const total = expected.games.length;
    for (let played = 0; played <= total; played++) {
      const stage = tournamentStage(player, age, 91, played)!;
      assert.equal(stage.done, played === total);
      assert.equal(stage.record.winner, stage.done ? stage.team : "");
      assert.equal(stage.record.won, stage.done);
      assert.deepEqual(stage.record.games, expected.games.slice(0, played));
      assert.equal(stage.fixtures.length, Math.max(3, Math.min(total, played + 1)));
      for (const [i, fixture] of stage.fixtures.entries()) {
        const { player: line, ...game } = fixture;
        const { opponent, round } = expected.games[i]!;
        assert.equal(!!line, i < played);
        assert.deepEqual(game, i < played ? expected.games[i] : { opponent, round });
      }
      for (const key of ["apps", "goals", "assists", "cleanSheets"] as const) {
        assert.equal(stage.record[key], stage.fixtures.reduce((n, f) => n + (f.player?.[key] ?? 0), 0));
      }
      if (played < 3) assert.deepEqual(stage.bracket, []);
      else if (!stage.done) {
        const round = expected.games[played]!.round;
        assert.ok(stage.bracket.every(m => m.round >= round));
        const upcoming = stage.bracket.filter(m => m.round === round);
        assert.equal(upcoming.length, round / 2);
        assert.ok(upcoming.every(m => m.x === undefined && m.y === undefined && !m.winner));
      } else {
        assert.equal(stage.bracket.length, draw - 1);
        assert.equal(stage.bracket.at(-1)!.winner, stage.team);
        assert.deepEqual(stage.record, expected);
        assert.deepEqual(tournamentStage(player, age, 91, 8), stage);
      }
    }
  }
});

test("shootouts, unused substitutes and clean sheets retain their original seeded outcomes", () => {
  const england = tournamentStage(setup("England", 3), 20, 91, 8)!;
  assert.deepEqual(england.record.games.slice(5), [
    { opponent: "CH", gf: 1, ga: 1, round: 8, pens: true },
    { opponent: "ES", gf: 0, ga: 0, round: 4, pens: true },
    { opponent: "CA", gf: 1, ga: 0, round: 2 },
  ]);
  assert.equal(england.record.goals, 3);
  assert.equal(england.record.assists, 2);
  const germany = tournamentStage(setup("Germany", 3, "GK"), 18, 91, 5)!;
  assert.equal(germany.done, true);
  assert.equal(germany.fixtures[3]!.player!.cleanSheets, 1);
  assert.equal(germany.fixtures[4]!.pens, false);
  assert.equal(germany.record.winner, "PT");
  assert.equal(germany.record.won, false);
  const missed = tournamentStage(setup("Germany", 5), 18, 91, 8)!.fixtures.find(f => f.player?.apps === 0)!;
  assert.deepEqual(missed.player, { apps: 0, goals: 0, assists: 0, cleanSheets: 0 });
});
