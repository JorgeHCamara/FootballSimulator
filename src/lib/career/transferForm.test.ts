import assert from "node:assert/strict";
import { test } from "node:test";
import { createRng, hashSeed } from "../../engine/rng.ts";
import { buildCareerData } from "./buildData.ts";
import { parseCareerData } from "./data.ts";
import { adaptation } from "./development.ts";
import { leagueFixtures } from "./divisions.ts";
import { points, seasonForm, simulateSeason, type LeagueFixture } from "./engine.ts";
import { careerDataForSave, retainQuality } from "./evolution.ts";
import { choose, newCareer, seasons, type SeasonRecord } from "./game.ts";

const data = parseCareerData(buildCareerData(), "current");
const setup = { seed: 25, name: "Jorge", country: "Germany", number: 9, foot: "right", position: "ST", speed: "intense" } as const;
const world = careerDataForSave(data, newCareer(data, setup));
const history: SeasonRecord[] = [24, 25].map(age => ({
  club: 131, league: "BL1", age, ovr: 86, minutes: 0.8, apps: 30, goals: 16, assists: 7,
  cleanSheets: 0, performance: 0.4, title: false, place: 3, promoted: false, relegated: false,
  captain: false, loan: false, value: 1, table: [[131, 34, 20, 8, 6, 66, 30]],
}));

test("adaptation varies by move, distance, experience and recent form, and skips returns", () => {
  const risk = (seed: number, league: string, past = history) => adaptation(data, past, 86, league, 6, seed, "ST");
  const draws = Array.from({ length: 500 }, (_, seed) => risk(seed, "BSA"));
  assert.ok(draws.some(x => x < 0) && draws.some(x => x > 0.15));
  const poor = history.map(s => ({ ...s, performance: -0.6, goals: 2, assists: 1 }));
  for (const [seed, value] of draws.entries()) {
    assert.equal(risk(seed, "BSA"), value);
    assert.ok(risk(seed, "BL1") <= value);
    assert.ok(risk(seed, "BSA", history.slice(-1)) >= value);
    assert.ok(risk(seed, "BSA", poor) > value);
  }
  assert.equal(risk(1, "PD", []), 0);
  assert.equal(adaptation(data, history, 131, "BL1", 1, 1, "ST"), 0);
});

test("an established forward can thrive or struggle after moving, with results tied to production", () => {
  let good = 0, poor = 0, helped = 0, hurt = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const input = { club: 86, league: "PD", position: setup.position, ovr: 86, minutes: 0.8,
      adaptation: adaptation(data, history, 86, "PD", 10, seed, "ST"), playerSeed: hashSeed(seed, 10, 0) };
    const draw = () => createRng(hashSeed(seed, "league", "PD", 26));
    const signed = simulateSeason(world, input, draw());
    const neutral = simulateSeason(world, { ...input, minutes: 0 }, draw());
    const row = signed.table[signed.place - 1]!;
    const gain = points(row) - points(neutral.table[neutral.place - 1]!);
    assert.ok(signed.goals + signed.assists <= row[5]);
    const form = seasonForm("ST", input.minutes, signed);
    if (form > 0.1) {
      good++;
      assert.ok(gain >= 0);
      if (gain > 0) helped++;
    }
    if (form < -0.2) {
      poor++;
      if (gain < 0) hurt++;
    }
  }
  assert.ok(good >= 180 && poor >= 40 && poor < 180, `good ${good}, poor ${poor}`);
  assert.ok(helped > 0.4 * good && hurt > 0);
});

test("signing abroad leaves the destination league's unrelated fixtures intact", () => {
  const start = newCareer(data, setup);
  start.decision!.options = [{ kind: "club", club: 131 }];
  const state = choose(data, start, 0);
  seasons(state)[0]!.ovr = 90;
  state.decision = { kind: "transfer", options: [{ kind: "club", club: 86 }, { kind: "stay" }] };
  const move = seasons(choose(data, state, 0)).at(-1)!;
  const stay = seasons(choose(data, state, 1)).at(-1)!;
  const other = ([, h, a]: LeagueFixture) => h !== 86 && a !== 86;
  assert.equal(move.league, "PD");
  assert.ok(move.fixtures!.some(other));
  assert.deepEqual(move.fixtures!.filter(other), leagueFixtures(stay.leagues!.PD!).filter(other));
});

test("production cushions small squad losses without erasing serious setbacks or adding growth", () => {
  const great = { ...history[1]!, goals: 30, assists: 15, performance: 0.9 };
  assert.equal(retainQuality(82, 81.9, "ST", great), 82);
  assert.ok(retainQuality(82, 81, "ST", great) <= 81.5);
  assert.equal(retainQuality(82, 83, "ST", great), 83);
  for (const change of [{ relegated: true }, { minutes: 0.1 }, { goals: 0, assists: 0, performance: -0.9 }])
    assert.equal(retainQuality(82, 81.9, "ST", { ...great, ...change }), 81.9);
});
