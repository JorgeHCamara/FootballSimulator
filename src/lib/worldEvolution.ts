import { expectations, starting } from "../engine/clubEvolution.ts";
import { continentalPlaces } from "../engine/continentalSlots.ts";
import { divisionConfig } from "./worldCountries.ts";
import { expectedGoals, outcomeProbabilities } from "../engine/match.ts";
import { MIN_GAMES } from "../engine/offseason.ts";
import type { Fixture, ResultMap } from "../engine/types.ts";
import type { DivisionSeason, World } from "./myWorld.ts";
import { COUNTRY_LEAGUES, divisionCountry } from "./worldCountries.ts";
import { firstPhaseRounds, serieCFormat } from "./worldSerieC.ts";
import { worldClubQualities, worldQuality } from "./worldQuality.ts";

// Keep per-club observations compact in browser storage.
type Development = [reputation: number, resources: number, surprise: number];
const round = (n: number) => Math.round(n * 1000) / 1000;

export interface Evolution {
  version: 1;
  dataset?: string;
  preseason?: Record<number, number>;
  clubs: Record<number, Development>;
}

const bounded = (n: number) => Math.min(99, Math.max(1, n));
const valid = (n: number) => Number.isFinite(n) && bounded(n) === n;

/** Repair optional observations independently of the playable save. */
export function observations(world: World): Evolution {
  const clubs: Evolution["clubs"] = {};
  const saved = world.evolution;
  if (saved?.version === 1) {
    for (const [key, value] of Object.entries(saved.clubs ?? {})) {
      const id = Number(key);
      if (world.clubs[id] && Array.isArray(value) && value.length === 3 && valid(value[0]) && valid(value[1]) && Number.isFinite(value[2]) && Math.abs(value[2]) <= 1)
        clubs[id] = value;
    }
  }
  for (const [id, q] of worldClubQualities({ divisions: world.divisions, ratings: world.levels })) {
    const [, reputation, resources] = starting(q, world.clubs[id]?.heritage ?? 0);
    clubs[id] ??= [reputation, resources, 0];
  }
  return { version: 1, clubs, ...(saved?.dataset ? {dataset: saved.dataset} : {}), ...(saved?.preseason ? {preseason: saved.preseason} : {}) };
}

/** Preseason strength cannot depend on the current table or edited scores. */
export function preseason(world: World, d: DivisionSeason) {
  const down = divisionConfig(d.code).zones.filter(z => z.kind === "relegation").reduce((n,z) => n + z.to - z.from + 1, 0);
  const q = (id: number) => world.evolution?.preseason?.[id] ?? worldQuality(d.code, ...world.levels[id]!);
  return expectations(d.clubs, q, down, continentalPlaces(d.code));
}

/** Freeze the prediction at entry. Real scores count towards projected position,
 * but only games played inside this world contribute to sporting surprise. */
export function forecast(world: World, d: DivisionSeason, fixtures: Fixture[], results: ResultMap = {}, current = false) {
  const strengths = new Map(d.clubs.map(id => {
    const [attack, defence] = world.ratings[id]!;
    return [id, { attack, defence }];
  }));
  const model = { ...world.params[d.code], strengths };
  const stats = new Map(d.clubs.map(id => [id, { points: -(d.deductions?.[id] ?? 0), difference: 0, games: 0 }]));
  const limit = d.code === "BSC" ? firstPhaseRounds(serieCFormat(world.year)) : Infinity;
  for (const f of fixtures) {
    const home = stats.get(f.homeId);
    const away = stats.get(f.awayId);
    if (!home || !away || f.matchday > limit) continue;
    if (f.result) {
      home.points += f.result.home > f.result.away ? 3 : Number(f.result.home === f.result.away);
      away.points += f.result.away > f.result.home ? 3 : Number(f.result.home === f.result.away);
      continue;
    }
    const p = outcomeProbabilities(expectedGoals(model, f.homeId, f.awayId), model.rho);
    const score = results[f.id];
    for (const [team, win, goals, conceded] of [
      [home, p.home, score?.home, score?.away],
      [away, p.away, score?.away, score?.home],
    ] as const) {
      const points = 3 * win + p.draw;
      team.points += current && goals !== undefined && conceded !== undefined ? (goals > conceded ? 3 : Number(goals === conceded)) : points;
      if (goals !== undefined && conceded !== undefined) {
        team.games++;
        team.difference += (goals > conceded ? 3 : Number(goals === conceded)) - points;
      }
    }
  }
  const sorted = [...stats].sort(([a, x], [b, y]) => y.points - x.points || a - b);
  return new Map(sorted.map(([id, s], i) => [id, {
    position: i + 1,
    surprise: s.games < MIN_GAMES ? 0 : Math.max(-1, Math.min(1, 2 * s.difference / s.games)),
  }]));
}

/** Observation only. Called once after all sporting outcomes have been decided. */
export function observeSeason(world: World, next: World, results: ResultMap[], schedules: Fixture[][]): World {
  const record = next.history.at(-1)!;
  const evolution = observations(world);
  delete evolution.preseason;
  const opening = worldClubQualities(world);
  const levels = worldClubQualities({ divisions: world.divisions, ratings: world.levels });
  const incoming = worldClubQualities(next);
  const destination = new Map(next.divisions.flatMap(d => d.clubs.map(id => [id, d.code] as const)));
  for (const [i, division] of record.divisions.entries()) {
    const baseline = preseason(world, world.divisions[i]!);
    const forecastByClub = forecast(world, world.divisions[i]!, schedules[i]!, results[i]!);
    const top = COUNTRY_LEAGUES[divisionCountry(division.code)][0] === division.code;
    const champions = next.winners?.filter(w => w.year === record.year && w.code === division.code);
    division.progress = division.rows.map(([id]) => {
      const prediction = forecastByClub.get(id)!;
      const target = destination.get(id);
      const [standing, resources] = evolution.clubs[id]!;
      const titles = top && champions?.some(w => w.top[0]?.[0] === id) ? 0.75 : 0;
      const cups = record.cups?.filter(c => c.final[0] === id).length ?? 0;
      const reputation = bounded(standing + 0.05 * (levels.get(id)! - standing) + Math.min(1, titles + cups * 0.25));
      const drift = target ? 0.15 * (0.6 * reputation + 0.4 * worldQuality(target, 1, 1) - resources) : 0;
      evolution.clubs[id] = [round(reputation), round(bounded(resources + Math.max(-2, Math.min(2, drift)))), round(prediction.surprise)];
      return [Math.round(opening.get(id)!), baseline.get(id)!.position, target ? Math.round(incoming.get(id)!) : null];
    });
  }
  return { ...next, evolution: observations({ ...next, evolution }) };
}
