import assert from "node:assert/strict";
import { it } from "node:test";
import { callUp } from "./callUp.ts";
import type { Tournament, TournamentRecord } from "./tournaments.ts";

const international = { apps: 3, goals: 1, assists: 0, cleanSheets: 0 };
const finals = (cup: Tournament, apps = 3): TournamentRecord => ({
  ...international, cup, apps, year: 2030, games: [], winner: "", won: false,
});

it("announces the first selection and skips routine calls, including a one-season gap", () => {
  assert.equal(callUp([]), undefined);
  assert.equal(callUp([{ age: 16, tournament: finals("world", 0) }]), undefined);
  const debut = { age: 17, international };
  assert.equal(callUp([{ age: 16 }, debut])?.kind, "debut");
  assert.equal(callUp([debut, { age: 18, international }]), undefined);
  assert.equal(callUp([debut, { age: 18 }, { age: 19, international }]), undefined);
});

it("announces every tournament for regular internationals only when they participate", () => {
  const previous = { age: 23, international };
  for (const cup of ["world", "euro", "copa", "gold", "africa", "asia", "oceania"] as const) {
    const current = { age: 24, international, tournament: finals(cup) };
    const announcement = callUp([previous, current]);
    assert.equal(announcement?.kind, cup === "world" ? "world" : "continental");
    assert.equal(announcement?.cup, cup);
    assert.equal(announcement?.debut, false);
    assert.equal(announcement?.returning, false);
    assert.equal(callUp([previous, { ...current, tournament: finals(cup, 0) }]), undefined);
    assert.equal(callUp([previous, current, { age: 25, international }]), undefined);
  }
});

it("counts full seasons since the latest call and announces a return after two missed seasons", () => {
  const selection = callUp([{ age: 16, international }, { age: 17, international },
    { age: 18 }, { age: 19 }, { age: 20, international }]);
  assert.equal(selection?.kind, "return");
  assert.equal(selection?.missed, 2);
  assert.equal(selection?.returning, true);
});

it("combines tournament and career milestones without announcing failed qualification", () => {
  for (const cup of ["euro", "copa", "gold", "africa", "asia", "oceania"] as const) {
    const selection = callUp([{ age: 20, international, tournament: finals(cup) }]);
    assert.equal(selection?.kind, "continental");
    assert.equal(selection?.cup, cup);
    assert.equal(selection?.debut, true);
  }
  const missed = { age: 16, international, tournament: finals("world", 0) };
  assert.equal(callUp([missed])?.kind, "debut");
  const world = { age: 20, international, tournament: finals("world") };
  const selection = callUp([missed, world]);
  assert.equal(selection?.kind, "world");
  assert.equal(selection?.missed, 3);
  assert.equal(selection?.firstWorld, true);
  assert.equal(selection?.year, 2030);
  assert.equal(callUp([world, { ...world, age: 24 }])?.firstWorld, false);
});
