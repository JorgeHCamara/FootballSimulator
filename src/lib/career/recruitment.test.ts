import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCareerData } from "./buildData.ts";
import { parseCareerData } from "./data.ts";
import { initialRosters } from "./divisions.ts";
import { roleOf } from "./engine.ts";
import { careerDataForSave } from "./evolution.ts";
import { expectedMinutes, newCareer, offerPool, structuralDecision, type SeasonRecord } from "./game.ts";

const data = parseCareerData(buildCareerData(), "recruitment");
const id = (name: string) => [...data.club.values()].find(c => c.name === name)!.id;
const setup = { name: "", number: 9, foot: "right", speed: "intense", seed: 1090 } as const;

// Only position and games played matter for the five-season selection window.
function standings(code: string, places: [number, number][]): SeasonRecord["table"] {
  const league = data.league.get(code)!;
  const order = league.clubs.map((_, i) => -1 - i);
  for (const [club, place] of places.sort((a,b) => a[1] - b[1])) order.splice(place - 1, 0, club);
  return order.slice(0, league.clubs.length).map(c => [c, league.games, 0, 0, 0, 0, 0]);
}

function season(club: number, league: string, age: number, ovr: number): SeasonRecord {
  return { club, league, age, ovr, table: standings(league, []), minutes: 0.85, apps: 32, goals: 19,
    assists: 8, cleanSheets: 0, performance: 0.6, place: 8, title: false, promoted: false,
    relegated: false, loan: false, captain: false, value: 10000000 };
}

test("Sport can recruit an 82 OVR Bahia starter after three Série A titles in five years", () => {
  const state = newCareer(data, { ...setup, country: "Brazil", position: "ST" });
  const club = id("Bahia"), sport = id("Sport"), league = "BSA";
  state.rosters = initialRosters(data, { ...state, club: sport, league });
  const seasons = [1, 3, 1, 2, 1].map((place, i) => ({
    ...season(club, league, 20 + i, 82), table: standings(league, [[sport, place], [club, 8]]),
  }));
  Object.assign(state, { age: 25, club, league, until: 25, signed: 20,
    blocks: [{ club, league, q: 72, loan: false, seasons }] });
  const evolution = state.evolution!;
  const row = evolution.clubs[sport]!;
  // Recorded end of the controlled Sport trajectory. A single title cannot skip the transition.
  row.splice(0, 3, 79.17, 69.29, 74.49);
  evolution.seasons = 1;
  assert.ok(!offerPool(careerDataForSave(data, state), state).includes(sport));
  evolution.seasons = 5;
  const world = careerDataForSave(data, state);
  assert.equal(roleOf(expectedMinutes(world, state, sport)), "starter");
  assert.ok(offerPool(world, state).includes(sport));
  assert.ok(Array.from({length: 100}, (_, seed) => structuralDecision(world,
    { ...state, setup: { ...state.setup, seed } })).some(d => d.options.some(o => o.kind === "club" && o.club === sport)));
  // A high-reputation club in sustained decline no longer qualifies.
  const flamengo = evolution.clubs[id("Flamengo")]!;
  assert.ok(offerPool(world, state).includes(id("Flamengo")));
  flamengo.splice(0, 3, 71.78, 89.86, 76.31);
  assert.ok(!offerPool(careerDataForSave(data, state), state).includes(id("Flamengo")));
  const pull = () => careerDataForSave(data, state).club.get(sport)!.recruitment!.pull;
  const before = pull();
  row[1] += 10;
  assert.ok(pull() > before);
  assert.ok(offerPool(careerDataForSave(data, state), state, 83).includes(sport));
  row[2] -= 15;
  assert.ok(pull() < before);
  assert.ok(!offerPool(careerDataForSave(data, state), state, 83).includes(sport));
  assert.equal(roleOf(expectedMinutes(careerDataForSave(data, state), state, sport)), "starter");

  // Ten seasons in, Sport has just crossed the usual two-point bid ceiling.
  evolution.seasons = 10;
  row.splice(0, 3, 84.28, 84.82, 82.22);
  const dominant = careerDataForSave(data, state);
  assert.equal(roleOf(expectedMinutes(dominant, state, sport)), "starter");
  assert.ok(offerPool(dominant, state).includes(sport));
  // A projected substitute cannot use the same exception.
  for (const s of seasons) Object.assign(s, { goals: 13, assists: 5, performance: 0.25 });
  assert.notEqual(roleOf(expectedMinutes(dominant, state, sport)), "starter");
  assert.ok(!offerPool(dominant, state).includes(sport));
  row[0] = 84;
  assert.ok(offerPool(careerDataForSave(data, state), state).includes(sport));
});

test("Birmingham's 76 OVR midfielder gets Newcastle rotation alongside an ambitious Bench bid", () => {
  const state = newCareer(data, { ...setup, country: "England", position: "CAM" });
  const club = id("Birmingham"), spurs = id("Tottenham"), forest = id("Nottm Forest"), newcastle = id("Newcastle");
  const evolution = state.evolution!;
  evolution.seasons = 13;
  for (const [target, q, rep, cash] of [[club, 67.18, 24.67, 63.3], [spurs, 76.99, 88.38, 75.95],
    [forest, 72.52, 59.43, 71.89], [newcastle, 72.62, 73.3, 71.69]] as const)
    evolution.clubs[target]!.splice(0, 3, q, rep, cash);
  const seasons = [15, 12, 13, 10, 9].map((place, i) => {
    const pl: [number, number][] = [[spurs, place]];
    const elc: [number, number][] = [];
    if (i === 0) elc.push([forest, 2]);
    else pl.push([forest, [4, 15, 11, 17][i-1]!]);
    if (i === 4) pl.push([newcastle, 15]);
    else elc.push([newcastle, [5, 12, 9, 2][i]!]);
    const record = season(club, i === 4 ? "ELC" : "EL1", 24 + i, i === 4 ? 76 : 75);
    record.leagues = { PL: { table: standings("PL", pl), results: "" },
      ELC: { table: standings("ELC", elc), results: "" } };
    if (i === 4) Object.assign(record, { table: record.leagues.ELC!.table, minutes: 0.84, apps: 42, goals: 13, assists: 20, performance: 0.28 });
    return record;
  });
  Object.assign(state, { age: 29, step: 14, club, league: "ELC", signed: 27, until: 30,
    blocks: [{ club, league: "ELC", q: 67, loan: false, seasons }] });
  // Isolate the three real buyers from the replay.
  state.rosters = Object.fromEntries(data.leagues.map(l => [l.code, l.code === "PL" ? [spurs, forest, newcastle] : []]));
  const world = careerDataForSave(data, state);
  const roles = [spurs, forest, newcastle].map(c => roleOf(expectedMinutes(world, state, c)));
  assert.deepEqual(roles, ["bench", "bench", "rotation"]);
  assert.deepEqual(offerPool(world, state), [spurs, forest, newcastle]);
  const bids = () => structuralDecision(world, state).options.filter(o => o.kind === "club").map(o => o.club);
  for (let step = 1; step <= 20; step++) {
    state.step = step;
    assert.deepEqual(bids(), [spurs, newcastle]);
  }
  state.rosters.PL = [spurs, forest];
  assert.deepEqual(bids(), [spurs, forest]);
});
