import assert from "node:assert/strict";
import { test } from "node:test";
import { leagueDepth, STEP, supportedOverall } from "../../engine/clubEvolution.ts";
import { createRng, hashSeed } from "../../engine/rng.ts";
import { buildCareerData } from "./buildData.ts";
import { parseCareerData, promotionPlaces } from "./data.ts";
import { advanceDivisions, applyReserveRules, initialRosters, seasonData } from "./divisions.ts";
import { playerImpact, simulateSeason, type TableRow } from "./engine.ts";
import { careerDataForSave, developClubs, seasonExpectations } from "./evolution.ts";
import { choose, newCareer, seasons, structuralDecision, type SeasonRecord } from "./game.ts";
import { reconcile } from "./storage.ts";

const data = parseCareerData(buildCareerData(), "current");
const start = (seed = 857) => newCareer(data, { seed, name: "Jorge", number: 10, foot: "right",
  country: "Germany", position: "CAM", speed: "intense" });

test("elite squads usually contend but can lose, with or without the player", () => {
  const world = careerDataForSave(data, start());
  for (const [league, club, minutes] of [["BL1", 132, 0], ["PD", 86, 0.85]] as const) {
    const places = Array.from({ length: 500 }, (_, i) => simulateSeason(world, {
      league, club, minutes, ovr: 84, position: "CAM",
    }, createRng(hashSeed(i, league)), undefined, undefined, createRng(hashSeed(i, "fixtures"))).place);
    const titles = places.filter(p => p === 1).length;
    const topFour = places.filter(p => p <= 4).length;
    assert.ok(topFour >= 460 && topFour < 500, league + " top four " + topFour);
    if (club === 132) assert.ok(titles >= 300 && titles <= 420, "Bayern titles " + titles);
    assert.ok(places.every(p => p <= world.league.get(league)!.clubs.length - world.league.get(league)!.down));
  }
});

test("one poor spell hurts a deep squad less, and a standout has more influence", () => {
  const effect = (q: number, ovr: number) => playerImpact("CAM", 0.85, -1, q, ovr).attack;
  assert.ok(effect(88, 84) > effect(70, 84));
  assert.ok(effect(88, 84) > effect(88, 96));
  assert.ok(effect(88, 84) < 1);
  assert.equal(playerImpact("CAM", 0, -1, 88, 84).attack, 1);
});

test("a club needs both resources and reputation to cushion an isolated setback", () => {
  assert.equal(supportedOverall(88, 86, 90, 65, 0), 86);
  assert.equal(supportedOverall(88, 86, 65, 90, 0), 86);
  assert.equal(supportedOverall(88, 86, 90, 90, 0), 87.2);
  assert.equal(supportedOverall(88, 86, 90, 90, 1), 86.6);
  assert.equal(supportedOverall(88, 86, 90, 90, 2), 86);
  assert.equal(supportedOverall(88, 89, 90, 90, 0), 89);
});

for (const [lower, upper, reserves] of [["SD", "PD", [20983, 131858]], ["DJL", "DED", [9983, 18278, 18748, 10597]]] as const) {
  test(lower + " passes all promotion places down the table and keeps senior teams separate", () => {
    const state = choose(data, start(), 0);
    const league = data.league.get(lower)!;
    const order = [...reserves, ...league.clubs.filter(id => data.club.get(id)!.reserveOf === undefined)];
    const promoted = order.slice(reserves.length, reserves.length + league.up);
    assert.deepEqual(promotionPlaces(data, order, league.up), promoted);
    const table: TableRow[] = order.map(id => [id, league.games, 0, 0, 0, 0, 0]);
    const record = { ...seasons(state)[0]!, league: lower, table };
    advanceDivisions(data, state, record);
    assert.deepEqual(record.table.map(r => r[0]), order);
    for (const id of promoted) assert.ok(state.rosters![upper]!.includes(id));
    for (const id of reserves) assert.ok(!state.rosters![upper]!.includes(id));

    const rosters = initialRosters(data, start());
    const senior = data.club.get(reserves[0])!.reserveOf!;
    const index = rosters[upper]!.indexOf(senior);
    const up = rosters[lower]!.indexOf(promoted[0]!);
    [rosters[upper]![index], rosters[lower]![up]] = [promoted[0]!, senior];
    applyReserveRules(data, rosters);
    assert.ok(!rosters[lower]!.includes(reserves[0]));
    const active = seasonData(data, { ...state, rosters });
    const season = simulateSeason(active, { league: lower, club: senior, minutes: 0, ovr: 80, position: "ST" }, createRng(1));
    assert.ok(season.table.every(r => r[1] === 2 * (season.table.length - 1)));
    const displaced = { ...state, rosters, club: reserves[0], league: lower, parent: null };
    const decision = structuralDecision(data, displaced);
    assert.equal(decision.kind, "free");
    assert.ok(decision.options.some(o => o.kind === "club"));
    assert.ok(!decision.options.some(o => o.kind === "club" && o.club === displaced.club));
    [rosters[upper]![index], rosters[lower]![rosters[lower]!.indexOf(senior)]] = [senior, promoted[0]!];
    applyReserveRules(data, rosters);
    assert.deepEqual(new Set(rosters[lower]), new Set(league.clubs));
  });
}

test("a saved Real Sociedad II promotion is repaired without replaying the season", () => {
  const saved = choose(data, start(), 0);
  saved.data = "before-reserve-rules";
  saved.club = 20983;
  saved.league = "PD";
  saved.rosters = initialRosters(data, start());
  const { PD, SD } = saved.rosters;
  const index = SD!.indexOf(saved.club);
  [SD![index], PD![0]] = [PD![0]!, saved.club];
  const nextEligible = seasons(saved)[0]!.leagues!.SD!.table.find(([id]) =>
    SD!.includes(id) && data.club.get(id)!.reserveOf === undefined)![0];
  const restored = reconcile(data, saved);
  assert.ok(restored.rosters!.PD!.includes(nextEligible));
  assert.equal(restored.league, "SD");
  assert.ok(restored.rosters!.SD!.includes(20983));
  assert.ok(!restored.rosters!.PD!.includes(20983));
  assert.equal(restored.rosters!.PD!.length, PD!.length);
  assert.deepEqual(restored.blocks, saved.blocks);
  assert.equal(PD![0], 20983);
  assert.deepEqual(reconcile(data, restored).rosters, restored.rosters);
});

function seasonEleven(packet = data) {
  let state = start();
  state.decision!.options = [{ kind: "club", club: 4471 }]; // Karlsruher
  while (state.age < 26) {
    const stay = state.decision!.options.findIndex(o => o.kind === "stay" || o.kind === "decline");
    state = choose(packet, state, Math.max(0, stay));
  }
  return state;
}

test("a poor individual season no longer sends Madrid down in the season 11 reproduction", () => {
  // The UAT draw gave Bayern fifth in season three and Madrid 18th on 41 points
  // with an 84 OVR attacking midfielder in the year eleven replay.
  const state = seasonEleven();
  const yearThree = seasons(state)[2]!.leagues!.BL1!.table;
  assert.ok(yearThree.slice(0, 4).some(r => r[0] === 132));
  const world = seasonData(careerDataForSave(data, state), state);
  assert.ok(world.league.get("PD")!.clubs.includes(86));
  // Use the original player's seed and low consistency to reproduce a severe slump.
  const result = simulateSeason(world, { league: "PD", club: 86, minutes: 0.85, ovr: 84, position: "CAM",
    consistency: 6, playerSeed: hashSeed(10857, 10, 0) }, createRng(hashSeed(10857, "league", "PD", 26)));
  assert.ok(result.performance! < -0.75);
  assert.ok(result.place <= 6);
});

test("league depth depends on current quality and backing after the opening squad turns over", () => {
  const opening = leagueDepth(88, 99, 90, 2);
  assert.equal(opening.edge, 0);
  for (const [q, rep, funds] of [[80, 99, 90], [88, 85, 90], [88, 99, 80]] as const)
    assert.deepEqual(leagueDepth(q, rep, funds, 10), opening);
  const established = leagueDepth(88, 99, 90, 10);
  assert.ok(established.edge > 0 && established.noise < opening.noise);
  assert.equal(leagueDepth(88, 99, 90, 4).edge, established.edge / 2);
  for (let q = 80; q < 99; q++) {
    const strength = (level: number) => STEP * level + leagueDepth(level, 99, 90, 10).edge;
    assert.ok(strength(q + 1) - strength(q) > STEP / 2);
  }
});

function madridPlaces(state: ReturnType<typeof seasonEleven>) {
  const world = seasonData(careerDataForSave(data, state), state);
  return Array.from({ length: 1000 }, (_, seed) => simulateSeason(world, {
    league: "PD", club: 86, minutes: 0.85, ovr: 84, position: "CAM",
  }, createRng(hashSeed(seed, 10, 0)), undefined, undefined, createRng(hashSeed(seed, 26, "fixtures"))).place);
}

test("Madrid remains a consistent top-four contender in the original mature league benchmark", () => {
  // Season 11 of seed 857 at 856c315. Fix the field and its opening Overall,
  // Reputation and Resources so a new continental draw cannot change the benchmark.
  const field = [
    [86, 92.5, 98.82, 90.61], [83, 89.74, 98.69, 88.44],
    [1068, 83.82, 97.36, 83.29], [93, 82.73, 96.71, 81.94],
    [102, 80.52, 74.15, 78.16], [89, 79.09, 76.35, 78.28],
    [97, 76.86, 46.78, 75.16], [85, 76.05, 50.56, 74.51],
    [94, 74.44, 94.22, 75.94], [101, 72.67, 32.52, 70.18],
    [243, 71.61, 86.96, 72.91], [2922, 70.36, 39.23, 68.7],
    [84, 70.21, 36.88, 68.05], [3751, 70.01, 23.95, 66.96],
    [4438, 69.94, 34.12, 67.82], [6832, 69.87, 16.8, 67.3],
    [98, 69.75, 25.56, 67.45], [20179, 65.79, 31.02, 63.44],
    [3842, 64.81, 19.91, 62.11], [3747, 64.42, 24.89, 61.97],
  ] as const;
  const state = start();
  state.rosters = initialRosters(data, state);
  state.evolution!.seasons = 10;
  const spanish = [...state.rosters.PD!, ...state.rosters.SD!];
  state.rosters.PD = field.map(([id, q, rep, funds]) => {
    state.evolution!.clubs[id]!.splice(0, 3, q, rep, funds);
    return id;
  });
  state.rosters.SD = spanish.filter(id => !state.rosters!.PD!.includes(id));
  const places = madridPlaces(state);
  const topFour = places.filter(p => p <= 4).length;
  assert.ok(topFour >= 980, "Madrid top four " + topFour);
  assert.ok(places.includes(1) && places.some(p => p > 1));
});

test("Madrid can win or miss the top four after ten seasons with and without events", () => {
  // The two histories can swap which has the stronger Madrid squad as rivals evolve.
  // Keep both benchmarks without requiring the event draw to hurt Madrid.
  const ordinary = seasonEleven({ ...data, clubEventMode: "off" });
  const events = seasonEleven();
  assert.equal(ordinary.evolution!.events, undefined);
  assert.notDeepEqual(ordinary.rosters!.PD, events.rosters!.PD);
  const topFour = [ordinary, events].map(state => {
    const places = madridPlaces(state);
    const titles = places.filter(p => p === 1).length;
    assert.ok(titles >= 200 && titles < 800, "Madrid titles " + titles);
    assert.ok(places.some(p => p > 4));
    return places.filter(p => p <= 4).length;
  });
  assert.ok(Math.min(...topFour) >= 900 && Math.max(...topFour) >= 950, "Madrid top four " + topFour);
});

test("a golden generation in Spain leaves Madrid without a direct event and replays deterministically", () => {
  const state = seasonEleven();
  assert.ok(state.evolution!.events!.starts.some(([id, year, kind]) => id === 97 && year === 5 && kind === "generation"));
  assert.ok(!state.evolution!.events!.starts.some(([id]) => id === 86));
  assert.ok(state.rosters!.PD!.slice(0, 4).includes(86));
  assert.deepEqual(seasonEleven(), state);
});

test("a mature Career projects new tactics from the saved identity on every reload", () => {
  const state = seasonEleven();
  const identity = state.evolution!.clubs[83]![3];
  const club = careerDataForSave(data, state).club.get(83)!;
  assert.notEqual(Math.sqrt(club.attack * club.defence), identity);
  assert.equal(state.evolution!.clubs[83]![3], identity);
  assert.deepEqual(careerDataForSave(data, structuredClone(state)).club.get(83), club);
});

test("Série A remains competitive over eleven Career seasons while Flamengo and Palmeiras still contend", () => {
  const ids = data.league.get("BSA")!.clubs;
  const favourites = ids.filter(id => ["Flamengo", "Palmeiras"].includes(data.club.get(id)!.name));
  assert.equal(favourites.length, 2);
  let distinct = 0;
  const titles = [0, 0];
  for (let seed = 1; seed <= 20; seed++) {
    let state = start(seed);
    state.decision!.options = [{ kind: "club", club: 4471 }];
    while (state.age < 27) {
      const stay = state.decision!.options.findIndex(o => o.kind === "stay" || o.kind === "decline");
      state = choose(data, state, Math.max(0, stay));
    }
    const winners = seasons(state).map(y => (y.league === "BSA" ? y.table : y.leagues!.BSA!.table)[0]![0]);
    distinct += new Set(winners).size;
    titles[0]! += winners.slice(0, 3).filter(id => favourites.includes(id)).length;
    titles[1]! += winners.slice(-3).filter(id => favourites.includes(id)).length;
  }
  assert.ok(distinct >= 80, "average at least four distinct champions");
  for (const count of titles) assert.ok(count >= 12 && count <= 45, count + " of 60 titles");
});

test("United keep the opening finish and can succeed or fail in their first summer", () => {
  const united = data.league.get("PL")!.clubs.find(id => data.club.get(id)!.name === "Man United")!;
  // Same opening tables as before the recovery rule, with different recruitment outcomes.
  for (const [seed, place, improved] of [[13, 17, true], [1, 15, false], [12, 20, false]] as const) {
    const state = start(seed);
    state.decision!.options = [{ kind: "club", club: 4471 }];
    const opening = state.evolution!.clubs[united]![0];
    const next = choose(data, state, 0);
    const table = seasons(next)[0]!.leagues!.PL!.table;
    assert.equal(table[place - 1]![0], united);
    assert.equal(next.evolution!.clubs[united]![0] > opening, improved);
  }
});

test("a mature Bundesliga keeps Bayern favoured while all three challengers can win", () => {
  const state = start(1);
  const evolution = state.evolution!;
  evolution.seasons = 15;
  // Rounded Overall, Reputation and Resources from seasons 12–20 before the fix.
  for (const [id, quality, reputation, resources] of [
    [132, 91.5, 99, 90], [124, 88, 98, 87], [131, 84, 84, 82],
    [11420, 83, 73, 80], [134, 81, 82, 79],
  ] as const) {
    evolution.clubs[id]!.splice(0, 3, quality, reputation, resources);
  }
  const world = careerDataForSave(data, state);
  const results = Array.from({ length: 1000 }, (_, i) => simulateSeason(world, {
    league: "BL1", club: 132, minutes: 0, position: "CAM", ovr: 84,
  }, createRng(hashSeed(i, "BL1")), undefined, undefined, createRng(hashSeed(i, "fixtures"))));
  const winners = results.map(r => r.table[0]![0]);
  assert.ok(winners.filter(id => id === 132).length >= 550);
  assert.ok(results.filter(r => r.place <= 4).length >= 980);
  const challengers = [131, 11420, 134]; // Leverkusen, Leipzig, Stuttgart
  for (const club of challengers) assert.ok(winners.includes(club));
  assert.ok(winners.filter(id => challengers.includes(id)).length >= 20);
});

test("Sport retains the benefit of 15 Série A finishes when its midfielder joins Athletico-PR", () => {
  const state = start();
  const sport = 7635;
  state.club = sport;
  state.league = "BSA";
  state.rosters = initialRosters(data, state);
  const history: SeasonRecord[] = [];
  // Ages 19–33. Approximate the reported finishes, averaging 12th without
  // any cup success or player-specific protection from losses.
  for (const place of [15, 10, 9, 16, 12, 11, 7, 12, 14, 10, 16, 13, 8, 15, 12]) {
    const world = seasonData(careerDataForSave(data, state), state);
    const ids = state.rosters.BSA!.filter(id => id !== sport);
    ids.splice(place - 1, 0, sport);
    const record: SeasonRecord = {
      age: 19 + history.length, club: sport, league: "BSA", ovr: 70, place,
      minutes: 0.68, performance: 0, apps: 26, goals: 3, assists: 7, cleanSheets: 0,
      title: false, promoted: false, relegated: false, captain: false, loan: false, value: 1,
      table: ids.map(id => [id, 38, 12, 10, 16, 40, 45]),
    };
    developClubs(world, state, record, history, seasonExpectations(world, new Map()), new Map());
    history.push(record);
  }
  const [q, rep, cash] = state.evolution!.clubs[sport]!;
  assert.ok(q >= 70 && q < 74 && rep >= 57 && rep < 66 && cash >= 70 && cash < 76, String([q, rep, cash]));
  const world = seasonData(careerDataForSave(data, state), state);
  const replay = (quality: number) => {
    const copy = structuredClone(state);
    copy.evolution!.clubs[sport]![0] = quality;
    const league = seasonData(careerDataForSave(data, copy), copy);
    let down = 0;
    for (let i = 0; i < 400; i++) {
      const result = simulateSeason(league, { club: 3458, league: "BSA", position: "CAM", ovr: 70, minutes: 0.5 },
        createRng(hashSeed(i, "league", "BSA", 34)));
      if (result.table.slice(-4).some(row => row[0] === sport)) down++;
    }
    return down;
  };
  assert.ok(world.league.get("BSA")!.clubs.includes(3458));
  const risk = replay(q);
  assert.ok(risk > 0 && risk < replay(68.87));
});

test("Career narrows a ten-point lead to 8.4 before adding temporary form", () => {
  const state = start();
  const evolution = state.evolution!;
  evolution.seasons = 6;
  const ids = data.league.get("PL")!.clubs;
  const leader = ids[0]!;
  for (const id of ids) evolution.clubs[id]!.splice(0, 3, 70, 50, 65);
  const tables = (overall: number, temporary: number) => {
    evolution.clubs[leader]![0] = overall;
    const world = careerDataForSave(data, state);
    world.recentForm = new Map([[leader, temporary * STEP]]);
    return Array.from({ length: 5 }, (_, i) => simulateSeason(world, {
      league: "PL", club: leader, minutes: 0, position: "CAM", ovr: 80,
    }, createRng(i)).table);
  };
  // With six points of permanent advantage the full temporary boost survives.
  const expected = tables(76, 2.4);
  assert.notDeepEqual(tables(76, 4), expected);
  assert.deepEqual(tables(80, 0), expected);
  assert.equal(evolution.clubs[leader]![0], 80);
});
