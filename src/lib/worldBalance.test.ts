import assert from "node:assert/strict";
import { test } from "node:test";
import { createRng } from "../engine/rng.ts";
import { leagueDepth, STEP, strength, topFlightForm } from "../engine/clubEvolution.ts";
import { buildCareerData } from "./career/buildData.ts";
import { parseCareerData } from "./career/data.ts";
import { worldCups, worldDivisions, type WorldCountry } from "./worldCountries.ts";
import { observeSeason, worldDepths } from "./worldEvolution.ts";
import { worldQuality } from "./worldQuality.ts";
import { createWorld, divisionState, setScore, simulateOfflineSeason, simulateRest, type StartPack } from "./myWorld.ts";

// Use the shared club data with fixed goal rates and generated calendars.
// No live results, deductions or forecasts can change this reproduction.
function start(countries: WorldCountry[] = ["ESP", "GER"]) {
  const data = parseCareerData(buildCareerData(), "audit");
  const pack: StartPack = {
    dataset: data.version, leagues: [], missing: [], seeds: {}, heritage: {},
    cups: worldCups(countries).map(code => ({
      code, year: 0, teams: [], real: [], entrants: {}, divisions: {},
    })),
  };
  for (const code of worldDivisions(countries)) {
    const league = data.league.get(code)!;
    const strengths: Record<number, [number, number]> = {};
    const teams = league.clubs.map(id => {
      const c = data.club.get(id)!;
      pack.seeds![id] = [Number(c.q.toFixed(2)), c.live ?? 0];
      pack.heritage![id] = c.heritage * 100;
      strengths[id] = [c.attack, c.defence];
      // Match the provider name used by the Segunda reserve rule.
      const name = c.name === "Celta Fortuna" ? "RC Celta Fortuna" : c.name;
      return { id, name, shortName: c.name, tla: c.tla };
    });
    pack.leagues.push({ code, teams, year: 2026, games: [],
      model: { avgHomeGoals: 1.5, avgAwayGoals: 1.2, rho: league.rho, strengths } });
  }
  const opening = pack.leagues[0]!;
  const world = createWorld(pack, { league: opening.code, club: opening.teams[0]!.id, countries }, 472, new Date(0));
  for (const d of world.divisions) delete d.games;
  return world;
}

test("My World season three keeps the Spanish favourites competitive in the 10th and 5th reproduction", () => {
  const third = simulateOfflineSeason(simulateOfflineSeason(start()));
  const finished = simulateOfflineSeason(third);
  const standings = finished.history[2]!.divisions.find(d => d.code === "PD")!.rows;
  const topFour = standings.slice(0, 4).map(([id]) => finished.clubs[id]!.realId);
  assert.ok(topFour.includes(86) && topFour.includes(83));
});

test("Rest of season draws usually keep deep squads in contention in both leagues", () => {
  let world = start();
  for (let year = 0; year < 10; year++) world = simulateOfflineSeason(world);
  for (const [code, ids] of [["PD", [86, 83]], ["BL1", [132]]] as const) {
    const runs = Array.from({ length: 100 }, (_, i) => {
      const played = simulateRest(world, code, createRng(i));
      return divisionState(played, code).rows.map(row => world.clubs[row.teamId]!.realId);
    });
    for (const id of ids) {
      const topFour = runs.filter(rows => rows.slice(0, 4).includes(id)).length;
      assert.ok(topFour >= 90, code + " " + id + " top four " + topFour);
      assert.ok(runs.some(rows => rows[0] !== id));
    }
  }
});

test("Brazilian league fixtures and forecasts use the smaller advantage without weakening cup ratings", () => {
  const world = start(["BRA"]);
  const league = world.divisions.find(d => d.code === "BSA")!;
  const flamengo = league.clubs.find(id => world.clubs[id]!.name === "Flamengo")!;
  const cup = worldDepths(world, league, "cup")!.get(flamengo)!;
  assert.equal(cup.edge, 0);
  assert.ok(worldDepths(world, league)!.get(flamengo)!.edge < cup.edge);
  const second = world.divisions.find(d => d.code === "BSB")!;
  assert.equal(worldDepths(world, second), undefined);

  const favourites = league.clubs.filter(id => ["Flamengo", "Palmeiras"].includes(world.clubs[id]!.name));
  assert.equal(favourites.length, 2);
  let lateTitles = 0;
  let distinct = 0;
  for (let seed = 1; seed <= 20; seed++) {
    let saved = { ...world, seed };
    const winners = new Set<number>();
    for (let i = 0; i < 11; i++) {
      saved = simulateOfflineSeason(saved);
      const winner = saved.history[i]!.divisions.find(d => d.code === "BSA")!.rows[0]![0];
      winners.add(winner);
      if (i >= 8 && favourites.includes(winner)) lateTitles++;
    }
    distinct += winners.size;
  }
  assert.ok(distinct >= 80, "average at least four distinct champions");
  assert.ok(lateTitles >= 12 && lateTitles <= 45, lateTitles + " of 60 titles");
});

test("Bundesliga challengers still compete for titles in My World seasons 12–20", () => {
  const opening = start();
  const challengers = new Set([131, 11420, 134]); // Leverkusen, Leipzig, Stuttgart
  let titles = 0, topTwo = 0, bayernTitles = 0, bayernTopFour = 0;
  for (let seed = 1; seed <= 20; seed++) {
    let world = { ...opening, seed };
    for (let year = 1; year <= 20; year++) {
      world = simulateOfflineSeason(world);
      if (year < 12) continue;
      const rows = world.history.at(-1)!.divisions.find(d => d.code === "BL1")!.rows;
      const top = rows.slice(0, 4).map(([id]) => world.clubs[id]!.realId!);
      if (challengers.has(top[0]!)) titles++;
      topTwo += top.slice(0, 2).filter(id => challengers.has(id)).length;
      if (top[0] === 132) bayernTitles++;
      if (top.includes(132)) bayernTopFour++;
    }
  }
  // 180 titles and 360 top-two places across the same 20 saves.
  assert.ok(titles >= 6 && topTwo >= 65, `challengers won ${titles}, top two ${topTwo}`);
  assert.ok(bayernTitles >= 108 && bayernTopFour >= 175, `Bayern won ${bayernTitles}, top four ${bayernTopFour}`);
});

test("My World reads Sport's previous Série A tables after reload and only rewards survival", () => {
  const promoted = simulateOfflineSeason({ ...start(["BRA"]), seed: 13 });
  const sport = promoted.divisions[0]!.clubs.find(id => promoted.clubs[id]!.realId === 7635)!;
  assert.ok(sport);
  // Replay identical completed tables with and without prior top-flight tenure.
  for (const seed of [1, 3]) {
    const next = simulateOfflineSeason({ ...promoted, seed });
    const year = next.history.at(-1)!;
    const prior = structuredClone(year);
    const rows = prior.divisions[0]!.rows;
    const index = rows.findIndex(row => row[0] === sport);
    rows.splice(10, 0, ...rows.splice(index, 1));
    const history = Array.from({ length: 12 }, (_, i) => ({ ...prior, year: year.year - 12 + i }));
    const before = { ...promoted, seed, history };
    const replay = observeSeason(JSON.parse(JSON.stringify(before)), structuredClone(next));
    const after = replay.evolution!.clubs[sport]!;
    const initial = next.evolution!.clubs[sport]!;
    if (seed === 1) {
      assert.ok(index >= 16);
      assert.deepEqual(after, initial);
      assert.deepEqual(replay.levels[sport], next.levels[sport]);
    } else {
      assert.ok(index < 16);
      assert.ok(after[0] > initial[0] && after[1] > initial[1]);
      assert.ok(worldQuality("BSA", ...replay.levels[sport]!) > worldQuality("BSA", ...next.levels[sport]!));
    }
  }
});

test("a mature My World applies domestic form only to the top flight and preserves cup form on reload", () => {
  let world = start(["ESP"]);
  for (let year = 0; year < 6; year++) world = simulateOfflineSeason(world);
  const [first, second] = world.divisions;
  const id = first!.clubs.find(id => world.clubs[id]!.realId === 86)!;
  const q = worldQuality("PD", ...world.levels[id]!);
  const [rep, funds] = world.evolution!.clubs[id]!;
  const cup = leagueDepth(q, rep, funds, 6);
  const league = topFlightForm(q, rep, funds, 6, "PD", 0.25);
  assert.ok(league.edge < cup.edge && league.noise > cup.noise);
  for (const save of [world, JSON.parse(JSON.stringify(world)) as typeof world]) {
    assert.deepEqual(worldDepths(save, first!)!.get(id), league);
    assert.deepEqual(worldDepths(save, first!, "cup")!.get(id), cup);
    assert.equal(worldDepths(save, second!), undefined);
  }
});

test("My World narrows an isolated lead before form, preserves cup strength and honours entered results", () => {
  let world = start(["ENG"]);
  for (let year = 0; year < 6; year++) world = simulateOfflineSeason(world);
  const first = world.divisions.find(d => d.code === "PL")!;
  const leader = first.clubs[0]!;
  for (const id of first.clubs) {
    world.levels[id] = strength(id === leader ? 80 : 70, 0, 1);
    world.evolution!.clubs[id] = [50, 65, 0];
  }
  const league = worldDepths(world, first)!;
  assert.ok(Math.abs(league.get(leader)!.edge + 1.6 * STEP) < 1e-10);
  assert.equal(worldDepths(world, first, "cup")!.get(leader)!.edge, 0);
  const fixture = divisionState(world, "PL").fixtures.find(f => f.homeId === leader)!;
  const manual = { home: 0, away: 4 };
  const edited = setScore(world, "PL", fixture, manual);
  const loaded = JSON.parse(JSON.stringify(edited)) as typeof world;
  const finish = (save: typeof world) => divisionState(simulateRest(save, "PL", createRng(10)), "PL").results;
  const results = finish(loaded);
  assert.deepEqual(results[fixture.id], manual);
  assert.deepEqual(results, finish(edited));
  assert.deepEqual(loaded.evolution, world.evolution);
});
