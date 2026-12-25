import { eventSeason, readEvents, type ClubEvents, type EventEvidence, type EventMode } from "../engine/clubEvents.ts";
import { CLUB_TIERS } from "../engine/leagueStrength.ts";
import {
  developClub, expectations, leagueDepth, momentum, poorSeasons, seasonStyle, standard, starting, strength, topFlightForms, topFlightHistory, type Attributes,
} from "../engine/clubEvolution.ts";
import { continentalPlaces } from "../engine/continentalSlots.ts";
import { expectedGoals, outcomeProbabilities } from "../engine/match.ts";
import { MIN_GAMES } from "../engine/offseason.ts";
import type { Fixture, ResultMap } from "../engine/types.ts";
import type { DivisionSeason, World } from "./myWorld.ts";
import { COUNTRY_LEAGUES, divisionConfig, divisionCountry } from "./worldCountries.ts";
import { firstPhaseRounds, serieCFormat } from "./worldSerieC.ts";
import { worldClubQualities, worldQuality } from "./worldQuality.ts";

// Keep per-club observations compact in browser storage.
type Development = [reputation: number, resources: number, lastChange: number];
const round = (n: number) => Math.round(n * 1000) / 1000;

export interface Evolution {
  version: 1;
  dataset?: string;
  preseason?: Record<number, number>;
  clubs: Record<number, Development>;
  events?: ClubEvents;
}

const bounded = (n: number) => Math.min(99, Math.max(1, n));
const valid = (n: number) => Number.isFinite(n) && bounded(n) === n;

export function historicalEstimate(code: DivisionSeason["code"], heritage?: number) {
  return standard(CLUB_TIERS[code]!.tier) + ((heritage ?? 50) - 50) / 10;
}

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
    if (!clubs[id]) {
      const titles = world.winners?.filter(w => w.top[0]?.[0] === id && COUNTRY_LEAGUES[divisionCountry(w.code)][0] === w.code).length ?? 0;
      clubs[id] = [bounded(reputation + titles * 3), resources, 0];
    }
  }
  let preseason = saved?.preseason;
  // A legacy mid-season save has live ratings. Use a neutral historical
  // approximation, never its partial table or an updated starting packet.
  for (const d of world.divisions) {
    if (!d.games?.some(g => g[4] !== null)) continue;
    for (const id of d.clubs) {
      if (valid(preseason?.[id] ?? 0)) continue;
      if (!preseason || preseason === saved?.preseason) preseason = { ...preseason };
      preseason[id] = historicalEstimate(d.code, world.clubs[id]?.heritage);
    }
  }
  const events = readEvents(saved?.events, world.history.length);
  return { version: 1, clubs, ...(events && { events }), ...(saved?.dataset ? { dataset: saved.dataset } : {}), ...(preseason ? { preseason } : {}) };
}

/** Preseason strength cannot depend on the current table or edited scores. */
export function preseason(world: World, d: DivisionSeason) {
  const down = divisionConfig(d.code).zones.filter(z => z.kind === "relegation").reduce((n,z) => n + z.to - z.from + 1, 0);
  const q = (id: number) => world.evolution?.preseason?.[id] ?? worldQuality(d.code, ...world.levels[id]!);
  return expectations(d.clubs, q, down, continentalPlaces(d.code));
}

/** Use the same top-flight depth in forecasts and simulated fixtures. */
export function worldDepths(world: World, d: DivisionSeason, competition: "league" | "cup" = "league") {
  const clubs = world.evolution?.clubs;
  if (!clubs || COUNTRY_LEAGUES[divisionCountry(d.code)][0] !== d.code) return undefined;
  const attributes = (id: number): Attributes | undefined => {
    const row = clubs[id];
    return row && [worldQuality(d.code, ...world.levels[id]!), row[0], row[1]];
  };
  const completed = world.history.length;
  if (competition === "league")
    return topFlightForms(d.clubs, attributes, completed, d.code, CLUB_TIERS[d.code]!.tier);

  const cups = new Map<number, ReturnType<typeof leagueDepth>>();
  for (const id of d.clubs) {
    const squad = attributes(id);
    if (squad) cups.set(id, leagueDepth(...squad, completed));
  }
  return cups;
}

/** Freeze the prediction at entry. Real scores count towards projected position,
 * but only games played inside this world contribute to sporting surprise. */
export function forecast(world: World, d: DivisionSeason, fixtures: Fixture[], results: ResultMap = {}, current = false) {
  const depths = worldDepths(world, d);
  const strengths = new Map(d.clubs.map(id => {
    const [attack, defence] = world.ratings[id]!;
    const depth = Math.exp(depths?.get(id)?.edge ?? 0);
    return [id, { attack: attack * depth, defence: defence / depth }];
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

/** Only the style of the measured attack and defence survives. The strength
 * ratio comes entirely from shared development. Levels retain absolute Q,
 * while match strengths are centred to keep league goal rates stable. */
export function observeSeason(world: World, next: World, policy: EventMode = "full", final = false): World {
  const record = next.history.at(-1)!;
  const evolution = observations(world);
  delete evolution.preseason;
  const levels = worldClubQualities({ divisions: world.divisions, ratings: world.levels });
  const destination = new Map(next.divisions.flatMap(d => d.clubs.map(id => [id, d.code] as const)));
  const lower = (code: DivisionSeason["code"]) => COUNTRY_LEAGUES[divisionCountry(code)][0] !== code;
  const poor = poorSeasons(world.history.slice(-4).flatMap(year =>
    year.divisions.map(d => ({ lower: lower(d.code), ids: d.rows.map(r => r[0]) }))));
  const topHalf = new Map<number, boolean>();
  for (const d of world.history.at(-1)?.divisions ?? [])
    d.rows.forEach(([id], i) => topHalf.set(id, i + 1 <= d.rows.length / 2));
  // Sample and older packs may reuse a provider number in multiple divisions.
  // Saved local IDs stay with those clubs even as they move or leave the ladder.
  const seen = new Set<number>();
  const reused = new Set<number>();
  for (const { realId } of Object.values(world.clubs)) {
    if (realId === undefined) continue;
    if (seen.has(realId)) reused.add(realId);
    seen.add(realId);
  }
  const tables: EventEvidence[][] = [];
  for (const [i, division] of record.divisions.entries()) {
    const baseline = preseason(world, world.divisions[i]!);
    const established = lower(division.code) ? undefined : topFlightHistory(world.history, year =>
      year.divisions.find(d => d.code === division.code)?.rows);
    const champions = next.winners?.filter(w => w.year === record.year && w.code === division.code);
    tables.push(division.rows.map(([id,,,,,,,,note], index): EventEvidence => {
      const expected = baseline.get(id)!;
      const target = destination.get(id);
      const [standing, resources, last] = evolution.clubs[id]!;
      const opening = levels.get(id)!;
      const champion = !!champions?.some(w => w.top[0]?.[0] === id);
      const initial: Attributes = [opening, standing, resources];
      const ordinary = developClub(initial, {
        history: established?.get(id),
        expected, place: index + 1, teams: division.rows.length,
        tier: CLUB_TIERS[division.code]!.tier, lower: lower(division.code),
        champion,
        relegated: note === "R", poorYears: poor.get(id),
        recentTitles: division.code === "BSA" && index === 0 ? world.history.slice(-4).filter(year =>
          year.divisions.find(d => d.code === division.code)?.rows[0]?.[0] === id).length : 0,
      }, momentum([last * 5]), {
        league: division.code, seed: world.seed, club: world.clubs[id]!.realId ?? id,
        years: world.history.length, preseason: world.evolution?.preseason?.[id],
      });
      const tier = CLUB_TIERS[division.code]!.tier;
      const { realId } = world.clubs[id]!;
      const key = realId !== undefined && !reused.has(realId) ? realId : "w" + id;
      return { id, key, opening: initial, ordinary,
        position: index + 1, expected: expected.position, previousTopHalf: topHalf.get(id), champion,
        move: !target ? "out" : target === division.code ? "same" : CLUB_TIERS[target]!.tier < tier ? "up" : "down" };
    }));
  }
  const { changes, events } = eventSeason("world", world.seed, next.history.length, tables, evolution.events, policy, final);
  if (events) evolution.events = events;
  for (const [i, division] of record.divisions.entries()) {
    division.progress = tables[i]!.map(({ id, ordinary, opening: [opening], expected }) => {
      const target = destination.get(id);
      const [q, rep, cash] = changes.get(id) ?? ordinary;
      evolution.clubs[id] = [rep, cash, round(Math.max(-1, Math.min(1, (q - opening) / 5)))];
      if (target) {
        const [a,b] = next.levels[id]!;
        const [attack, defence] = strength(q, CLUB_TIERS[target]!.tier, Math.sqrt(a*b));
        next.levels[id] = [round(attack), round(defence)];
      }
      return [Math.round(opening), expected, target ? Math.round(q) : null];
    });
  }
  for (const d of next.divisions) {
    // Keep measured style in levels. Only match ratings get the current
    // tactical variation, so it never compounds in the stored quality.
    const mean = (k: 0|1) => Math.exp(d.clubs.reduce((sum,id) => sum + Math.log(next.levels[id]![k]),0) / d.clubs.length);
    const ma = mean(0);
    const md = mean(1);
    const styles = d.clubs.map(id => {
      const [attack, defence] = next.levels[id]!;
      const identity = Math.sqrt((attack / ma) * (defence / md));
      return seasonStyle(identity, world.seed, next.clubs[id]!.realId ?? id, next.history.length);
    });
    const centre = Math.exp(styles.reduce((sum, style) => sum + Math.log(style), 0) / styles.length);
    d.clubs.forEach((id, i) => {
      const [attack, defence] = next.levels[id]!;
      const ratio = Math.sqrt((attack / ma) / (defence / md));
      const style = styles[i]! / centre;
      next.ratings[id] = [round(style * ratio), round(style / ratio)];
    });
  }
  return { ...next, evolution: observations({ ...next, evolution }) };
}
