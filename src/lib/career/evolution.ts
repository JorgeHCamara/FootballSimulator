import { eventSeason, readEvents, type ClubEvents, type EventEvidence, type EventMode } from "../../engine/clubEvents.ts";
import {
  contention, developClub, expectations, MIN_LEVEL, momentum, poorSeasons, seasonStyle,
  starting, STEP, strength, topFlightHistory, type Attributes, type SeasonEvidence,
} from "../../engine/clubEvolution.ts";
import { continentalPlaces } from "../../engine/continentalSlots.ts";
import type { CareerData } from "./data.ts";
import type { CareerState, SeasonRecord } from "./game.ts";
import { FULL_SHARE, ROTATION, type Position } from "./constants.ts";
import { clamp, seasonForm } from "./engine.ts";
import { clubForm } from "./divisions.ts";

// Freeze the original style and odds with the save. Last change supplies momentum
// without keeping hundreds of per-season club records.
type Row = [...Attributes, style: number, odds: number | null, change: number, squad: number];
export interface CareerEvolution {
  version: 1;
  dataset: string;
  seasons: number;
  clubs: Record<number, Row>;
  events?: ClubEvents;
}
export type Runs = Map<number, NonNullable<SeasonEvidence["continental"]>>;

export function migrateClubs(data: CareerData, state: CareerState): CareerEvolution {
  const saved = state.evolution;
  const history = state.blocks.flatMap(b => b.seasons);
  const legacy = !saved && history.length > 0;
  const latest = new Map(state.blocks.map(b => [b.club,b.q]));
  const form = legacy ? clubForm(data, history) : undefined;
  const clubs: Record<number, Row> = {};
  let changed = false;
  for (const c of data.club.values()) {
    const row = saved?.clubs?.[c.id];
    if (Array.isArray(row) && row.length === 7 && Number.isFinite(row[6]) && row.slice(0,3).every(x => typeof x === "number" && x >= 1 && x <= 99) &&
        Number.isFinite(row[3]) && row[3] > 0 && (row[4] === null || Number.isFinite(row[4])) && Number.isFinite(row[5])) {
      clubs[c.id] = row;
      continue;
    }
    changed = true;
    const opening = legacy ? latest.get(c.id) ?? c.q + (form?.get(c.id) ?? 0) / STEP : c.q;
    const values = starting(opening, c.heritage * 100, legacy ? 0 : c.live);
    if (legacy) {
      // Old archives contain real winners but no annual attributes. Recover
      // that evidence once without replaying the saved seasons or changing Q.
      for (const year of history) {
        const title = data.leagues.some(l => !l.up &&
          (year.league === l.code ? year.table : year.leagues?.[l.code]?.table)?.[0]?.[0] === c.id);
        const continental = year.cups?.some(cup => cup.winner === c.id &&
          ["Champions League", "Libertadores"].includes(cup.name));
        if (title || continental) values[1] = Math.min(99, values[1] + (continental ? 6 : 3));
      }
    }
    clubs[c.id] = [...values, Math.round(10000 * Math.sqrt(c.attack * c.defence)) / 10000, c.odds ?? null, 0, legacy ? values[0] : c.q];
  }
  const seasons = saved?.seasons ?? history.length;
  const events = readEvents(saved?.events, seasons);
  if (saved && !changed && events === saved.events) return saved;
  return { version: 1, dataset: saved?.dataset ?? state.data, seasons, clubs, ...(events && { events }) };
}

const playerScale = (q: number) => q > 88 ? 88 + (q - 88) / 2 : q;

/** Existing contracts and academy pathways outlast a short run of form.
 * After two seasons for development or the five-season selection window,
 * replace the opening squad over a four-year recruitment cycle. Compress only the player comparison above 88. */
export function squadQuality(evolution: CareerEvolution, id: number, selection = false) {
  const [q,,,,,,opening] = evolution.clubs[id]!;
  const target = playerScale(q);
  return opening + Math.min(1, Math.max(0, (evolution.seasons - (selection ? 5 : 2)) / 4)) * (target - opening);
}

/** Recruitment reacts a season before training catches up. Use the same
 * player scale for both sides of a transfer. Money and prestige only affect
 * a buyer's reach, never how hard it is to earn minutes in that squad. */
function recruitment(evolution: CareerEvolution, id: number) {
  const [overall, reputation, resources,,,, opening] = evolution.clubs[id]!;
  const weight = Math.min(1, Math.max(0, (evolution.seasons - 1) / 4));
  const level = opening + weight * (playerScale(overall) - opening);
  // A ten-point budget gap is worth 1.5 OVR, the same reputation gap 0.5.
  // Never let either turn a modest side into an elite buyer by itself.
  const advantage = 0.15 * (resources - overall) + 0.05 * (reputation - overall);
  return { level, pull: level + weight * Math.max(-2, Math.min(2, advantage)) };
}

/** Never mutate the static packet shared by multiple careers. */
export function careerDataForSave(data: CareerData, state: CareerState): CareerData {
  const evolution = state.evolution;
  if (!evolution || data.evolution === evolution) return data;
  const club = new Map(data.club);
  const years = evolution.seasons;
  for (const c of data.club.values()) {
    const [q, rep, , style, odds] = evolution.clubs[c.id]!;
    const tier = data.league.get(c.league)!.tier;
    const [attack, defence] = strength(q, tier, seasonStyle(style, state.setup.seed, c.id, years));
    const level = MIN_LEVEL + (q - 48) * STEP;
    const projected = 25 * Math.max(0, Math.min(1, (level - tier * Math.log(0.85)) / 0.3)) ** 2;
    const weight = Math.max(0, 1 - years / 5);
    club.set(c.id, { ...c, attack, defence, c: level, q: squadQuality(evolution, c.id),
      recruitment: recruitment(evolution, c.id), heritage: rep / 100,
      odds: odds === null || !weight ? undefined : odds * weight + projected * (1 - weight) });
  }
  for (const league of data.leagues) {
    if (!state.rosters) continue;
    const ids = state.rosters[league.code] ?? league.clubs;
    ids.filter(id => club.has(id)).sort((a,b) => club.get(b)!.recruitment!.level - club.get(a)!.recruitment!.level || a-b).forEach((id,i) => {
      club.get(id)!.rank = i + 1;
    });
  }
  return { ...data, club, evolution };
}

export function seasonExpectations(data: CareerData, fields: Map<string, number[]>) {
  const q = (id: number) => data.evolution?.clubs[id]?.[0] ?? data.club.get(id)!.q;
  const international = new Map<number, number>();
  for (const [name, entrants] of fields) {
    const ids = entrants.filter(id => data.club.has(id));
    if (ids.length > 1) for (const [id, value] of contention(ids, q, name)) international.set(id, value);
  }
  return new Map(data.leagues.flatMap(l => [...expectations(l.clubs, q, l.down, continentalPlaces(l.code), international)]));
}

/** A productive regular can offset a small loss of squad quality. The
 * finish already rewards good results, so this never adds growth on top. */
export function retainQuality(q: number, next: number, position: Position, year: SeasonRecord) {
  if (next >= q || year.relegated || year.minutes < ROTATION) return next;
  const form = seasonForm(position, year.minutes, year);
  if (form <= 0.1) return next;
  const share = Math.min(1, year.minutes / FULL_SHARE);
  const fit = clamp((year.ovr - playerScale(q) + 8) / 8, 0, 1);
  const credit = Math.min(0.5, form - 0.1) * share * fit;
  return Math.min(q, Math.round((next + credit) * 100) / 100);
}

export function developClubs(data: CareerData, state: CareerState, record: SeasonRecord,
  history: SeasonRecord[], expected: ReturnType<typeof seasonExpectations>, runs: Runs,
  policy: EventMode = "full", final = false) {
  const before = state.evolution!;
  const clubs = { ...before.clubs };
  const tables: EventEvidence[][] = [];
  const destinations = new Map<number, number>();
  for (const league of data.leagues)
    for (const id of state.rosters![league.code] ?? []) destinations.set(id, league.tier);
  const previous = history.at(-1);
  const topHalf = new Map<number, boolean>();
  if (previous) for (const league of data.leagues) {
    const old = league.code === previous.league ? previous.table : previous.leagues?.[league.code]?.table;
    old?.forEach(([id], i) => topHalf.set(id, i + 1 <= old.length / 2));
  }
  const poor = poorSeasons(history.slice(-4).flatMap(year => data.leagues.map(l => ({
    lower: !!l.up, ids: (year.league === l.code ? year.table : year.leagues?.[l.code]?.table ?? []).map(r => r[0]),
  }))));
  for (const l of data.leagues) {
    const table = record.league === l.code ? record.table : record.leagues?.[l.code]?.table;
    const established = l.up ? undefined : topFlightHistory(history, year =>
      year.league === l.code ? year.table : year.leagues?.[l.code]?.table);
    const evidence: EventEvidence[] = [];
    tables.push(evidence);
    table?.forEach(([id], i) => {
      const [q, rep, resources, style, odds, last, squad] = before.clubs[id]!;
      const values = developClub([q, rep, resources], {
        tier: l.tier, teams: table.length, place: i+1, lower: !!l.up, champion: i === 0,
        history: established?.get(id),
        expected: expected.get(id)!, continental: runs.get(id), poorYears: poor.get(id),
        relegated: i >= table.length - l.down,
        recentTitles: l.code === "BSA" && i === 0 ? history.slice(-4).filter(year =>
          (year.league === l.code ? year.table : year.leagues?.[l.code]?.table)?.[0]?.[0] === id).length : 0,
      }, momentum([last]), {
        league: l.code, seed: state.setup.seed, club: id, years: before.seasons, preseason: squad,
      });
      if (id === record.club) values[0] = retainQuality(q, values[0], state.setup.position, record);
      const tier = destinations.get(id);
      const run = runs.get(id);
      const prediction = expected.get(id)!;
      evidence.push({ id, key: data.club.get(id)?.canonical ?? id, opening: [q,rep,resources], ordinary: values,
        position: i + 1, expected: prediction.position, previousTopHalf: topHalf.get(id), champion: i === 0,
        move: tier === undefined ? "out" : tier < l.tier ? "up" : tier > l.tier ? "down" : "same",
        breakthrough: run?.round === 1 && (run.name === "Champions League" || run.name === "Libertadores") &&
          prediction.continental !== undefined && prediction.continental < .25 });
      clubs[id] = [...values, style, odds, Math.round((values[0] - q) * 100) / 100, squad];
    });
  }
  const seasons = before.seasons + 1;
  const { changes, events } = eventSeason("career", state.setup.seed, seasons, tables, before.events, policy, final);
  for (const [id, [q,,cash]] of changes) {
    const row = clubs[id]!;
    row[0] = q;
    row[2] = cash;
    row[5] = Math.round((q - before.clubs[id]![0]) * 100) / 100;
  }
  state.evolution = { ...before, seasons, clubs, ...(events && { events }) };
  for (const ids of Object.values(state.rosters!)) ids.sort((a,b) => clubs[b]![0] - clubs[a]![0] || a-b);
}
