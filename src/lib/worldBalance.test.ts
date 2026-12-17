import assert from "node:assert/strict";
import { test } from "node:test";
import { createRng } from "../engine/rng.ts";
import { buildCareerData } from "./career/buildData.ts";
import { parseCareerData } from "./career/data.ts";
import { createWorld, divisionState, simulateOfflineSeason, simulateRest, type StartPack } from "./myWorld.ts";

// Use the shared club data with fixed goal rates and generated calendars.
// No live results, deductions or forecasts can change this reproduction.
function start() {
  const data = parseCareerData(buildCareerData(), "audit");
  const pack: StartPack = {
    dataset: data.version, leagues: [], missing: [], seeds: {}, heritage: {},
    cups: (["CDR", "DFB"] as const).map(code => ({
      code, year: 0, teams: [], real: [], entrants: {}, divisions: {},
    })),
  };
  for (const code of ["PD", "SD", "BL1", "BL2"] as const) {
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
  const world = createWorld(pack, { league: "PD", club: 86, countries: ["ESP", "GER"] }, 472, new Date(0));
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
