import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCareerData, careerDataVersion } from "./buildData.ts";
import { callUp } from "./callUp.ts";
import { parseCareerData } from "./data.ts";
import { advanceTournament, choose, currentTournament, finishTournament, newCareer, seasons, type CareerState } from "./game.ts";
import { reconcile } from "./storage.ts";

const body = buildCareerData();
const data = parseCareerData(body, careerDataVersion(body));

function start(country: string, age: number, seed: number) {
  const career = newCareer(data, { country, name: "Test", number: 9, position: "ST", foot: "right", speed: "intense", seed });
  return { ...career, age, initialOvr: 95, dynamicPotential: 96, potential: 96 };
}

const stored = (s: CareerState): CareerState => JSON.parse(JSON.stringify(s));

test("a call-up opens the draw before world awards, potential updates and offers", () => {
  const prior = start("France", 28, 1);
  const draw = choose(data, prior, 0, undefined, "interactive");
  const year = seasons(draw)[0]!;
  assert.equal(draw.pendingTournament?.played, 0);
  assert.equal(draw.decision, null);
  assert.equal(draw.dynamicPotential, prior.dynamicPotential);
  assert.equal(year.tournament, undefined);
  assert.ok(year.international?.apps);
  assert.equal(callUp([year], draw.pendingTournament)?.kind, "world");
  assert.ok(year.awards?.every(a => a.kind === "scorer"));
  assert.equal(choose(data, draw, 0), draw);
  assert.equal(finishTournament(data, draw), draw);

  // The domestic season has already closed. Tournament decisions cannot
  // reroll the next season's projects or apply a second installment.
  const evolution = stored(draw).evolution!;
  assert.ok(evolution.events?.starts.length);
  assert.equal(evolution.seasons, 1);
  const recap = advanceTournament(draw, "skip");
  assert.ok(currentTournament(recap)?.done);
  assert.equal(advanceTournament(recap), recap);
  const finished = finishTournament(data, recap);
  assert.deepEqual(stored(finished).evolution, evolution);
  const result = seasons(finished)[0]!;
  assert.ok(result.awards?.some(a => a.kind === "fifa"));
  assert.equal(result.international?.apps, year.international.apps + result.tournament!.apps);
  assert.ok(finished.decision);
  assert.equal(finishTournament(data, finished), finished);
  assert.equal(year.tournament, undefined);
  assert.deepEqual(finished, choose(data, prior, 0));
});

test("resuming every fixture and skipping mid-tournament agree with a single uninterrupted season", () => {
  for (const [country, age, seed] of [["England", 20, 3], ["Germany", 18, 38], ["Brazil", 18, 1], ["France", 40, 5]] as const) {
    const prior = start(country, age, seed);
    const instant = choose(data, prior, 0);
    const finals = seasons(instant)[0]!.tournament!;
    assert.ok(finals.apps > 0);
    let state = choose(data, prior, 0, undefined, "interactive");
    for (let i = 0; i <= finals.games.length; i++) {
      state = reconcile(data, stored(state));
      assert.equal(state.pendingTournament?.played, i);
      assert.equal(state.retired, false);
      assert.equal(state.decision, null);
      assert.deepEqual(currentTournament(state)!.record.games, finals.games.slice(0, i));
      if (i === 2) assert.deepEqual(stored(finishTournament(data, advanceTournament(state, "skip"))), stored(instant));
      if (i < finals.games.length) state = advanceTournament(state);
    }
    assert.deepEqual(stored(finishTournament(data, state)), stored(instant));
    assert.equal(instant.retired, age === 40);
  }
});

test("a data refresh during a tournament keeps the same draw and postpones the decision", () => {
  const pending = advanceTournament(choose(data, start("England", 20, 3), 0, undefined, "interactive"));
  const refreshed = reconcile(data, { ...stored(pending), data: "old" });
  assert.equal(refreshed.decision, null);
  assert.deepEqual(currentTournament(refreshed), currentTournament(pending));
  assert.ok(finishTournament(data, advanceTournament(refreshed, "skip")).decision);
});

test("no tournament pause outside the calendar, after failed qualification or when omitted", () => {
  for (const prior of [start("England", 17, 1), start("Canada", 16, 46), start("Canada", 17, 11)]) {
    const next = choose(data, prior, 0, undefined, "interactive");
    assert.equal(next.pendingTournament, undefined);
    assert.ok(next.decision);
    assert.deepEqual(next, choose(data, prior, 0));
  }
});
