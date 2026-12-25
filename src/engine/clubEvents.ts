import type { Attributes } from "./clubEvolution.ts";
import { firstDraw, hashSeed } from "./rng.ts";

// Version 1. A row is a start, never a balance to be repaid on expiry.
// Rates are basis points. Keep interval order stable for deterministic replay.
export const catalogue = {
  takeover:    { rate: 8,   overall: [0, .75, 1.25, .5], budget: [4, 3, 2, 1] },
  investment:  { rate: 30,  overall: [0, .35, .25],      budget: [2, 1.5, .5] },
  generation:  { rate: 12,  overall: [.5, 1.25, 1, .5],  budget: [] },
  project:     { rate: 30,  overall: [.5, .75, .5],      budget: [] },
  recruitment: { rate: 25,  overall: [1, .25],           budget: [] },
  crisis:      { rate: 60,  overall: [-.5, -1, -.5],     budget: [-2, -2, -1] },
  instability: { rate: 60,  overall: [-1, -.5],          budget: [] },
  withdrawal:  { rate: 200, overall: [-.25, -.5],        budget: [-2, -1] },
} as const;

export type ClubEvent = keyof typeof catalogue;
export type EventStart = [club: number, firstSeason: number, kind: ClubEvent, revival?: 1];
export interface ClubEvents {
  version: 1;
  starts: EventStart[];
  // Actual competition results have no schedule or cooldown.
  breakthroughs?: [club: number, completedSeason: number][];
}
export type EventMode = "off" | "funding" | "full";
export interface EventEvidence {
  id: number;
  key: string | number;
  opening: Attributes;
  ordinary: Attributes;
  position: number;
  expected: number;
  previousTopHalf?: boolean;
  champion: boolean;
  move: "up" | "down" | "same" | "out";
  breakthrough?: boolean;
}

const kinds = Object.keys(catalogue) as ClubEvent[];
const funded = (kind: ClubEvent) => kind === "takeover" || kind === "investment";
const negative = (kind: ClubEvent) => kind === "crisis" || kind === "instability" || kind === "withdrawal";
export const lastSeason = (e: EventStart) => e[1] + catalogue[e[2]].overall.length - 1;

export function activeEvent(events: ClubEvents | undefined, id: number, season: number) {
  return events?.starts.find(e => e[0] === id && e[1] <= season && season <= lastSeason(e));
}

function available(kind: ClubEvent, year: number, past: EventStart[]) {
  const last = past.at(-1);
  if (last && year <= lastSeason(last) + 3) return false;
  if (kind === "withdrawal" && (!last || !funded(last[2]) || year > lastSeason(last) + 6)) return false;
  return !past.some(e => (kind === e[2] && year - e[1] < 10) ||
    (negative(kind) && negative(e[2]) && year <= lastSeason(e) + 5));
}

/** Decode sparse saves without replaying any past effects or assigning orphaned
 * stories to replacements. A missing journal is the legacy representation. */
export function readEvents(saved: ClubEvents | undefined, completed: number): ClubEvents | undefined {
  if (saved?.version !== 1) return;
  const starts: EventStart[] = [];
  const past = new Map<number, EventStart[]>();
  const rows = Array.isArray(saved.starts) ? saved.starts.filter(e => Array.isArray(e) &&
    Number.isSafeInteger(e[0]) && Number.isSafeInteger(e[1]) && e[1] >= 2 && e[1] <= completed + 1 &&
    kinds.includes(e[2])).sort((a,b) => a[1] - b[1] || a[0] - b[0]) : [];
  for (const [id, year, kind, revival] of rows) {
    const list = past.get(id) ?? [];
    if (!available(kind, year, list)) continue;
    const e: EventStart = [id, year, kind];
    if (revival === 1 && (kind === "investment" || kind === "project")) e.push(1);
    starts.push(e);
    list.push(e);
    past.set(id, list);
  }
  const breakthroughs: NonNullable<ClubEvents["breakthroughs"]> = [];
  const seen = new Set<string>();
  for (const row of Array.isArray(saved.breakthroughs) ? saved.breakthroughs : []) {
    if (!Array.isArray(row)) continue;
    const [id, year] = row;
    if (!Number.isSafeInteger(id) || !Number.isSafeInteger(year) || year < 1 || year > completed || seen.has(id + "/" + year)) continue;
    breakthroughs.push([id, year]);
    seen.add(id + "/" + year);
  }
  if (!starts.length && !breakthroughs.length) return;
  const clean: ClubEvents = { version: 1, starts, ...(breakthroughs.length ? { breakthroughs } : {}) };
  return JSON.stringify(clean) === JSON.stringify(saved) ? saved : clean;
}

export function eligible(kind: ClubEvent, club: EventEvidence, teams: number, median: number) {
  const { ordinary: [q,,b], champion, position, move, expected } = club;
  const up = move === "up", down = move === "down", top = position <= teams / 2;
  if (move === "out") return false;
  switch (kind) {
    case "takeover": return !champion && b < 80 && b <= median + 2;
    case "investment": return !champion && b < 80 && (up || top);
    case "generation": return q < 87;
    case "project": return !champion && q < 85 && (up || (top && club.previousTopHalf === true));
    case "recruitment": return !champion && q < 85 && !down;
    case "crisis": return b >= 40 && (down || b >= q + 4 || (position > 2 * teams / 3 && b >= median));
    case "instability": return !champion && (down || (position - expected) / Math.max(1, teams - 1) >= .2);
    case "withdrawal": return true; // checked against funding history in available()
  }
}

function adjust(open: number, ordinary: number, delta: number, loss: number, gain: number) {
  if (!delta) return ordinary;
  const room = delta > 0 ? 99 - ordinary : ordinary - 30;
  const next = ordinary + delta * Math.min(1, Math.max(0, room / 15));
  return Math.round(100 * Math.max(1, open - loss, Math.min(99, open + gain, next))) / 100;
}

export function installment(club: EventEvidence, kind: ClubEvent, index: number): Attributes {
  const [q, rep, b] = club.ordinary;
  const [open,,cash] = club.opening;
  const schedule = catalogue[kind];
  const converts = !funded(kind) || cash >= open - (kind === "takeover" ? 2 : 5);
  return [adjust(open, q, converts ? schedule.overall[index] ?? 0 : 0, 3, 5),
    rep, adjust(cash, b, schedule.budget[index] ?? 0, 2, 4)];
}

function candidate(draw: number) {
  let end = 0;
  for (const kind of kinds) {
    end += catalogue[kind].rate;
    if (draw * 10000 < end) return kind;
  }
}

/** All divisions have already finished ordinary development. Only changed
 * clubs need new values. No random draw ever consumes a match or player stream. */
export function eventSeason(mode: "career" | "world", seed: number, completed: number,
  tables: EventEvidence[][], saved?: ClubEvents, policy: EventMode = "full", final = false) {
  const changes = new Map<number, Attributes>();
  if (policy === "off") return { changes, events: saved };
  const year = completed + 1;
  const recent = new Map<number, EventStart[]>();
  const starts: EventStart[] = [];
  const news: NonNullable<ClubEvents["breakthroughs"]> = [];
  for (const e of saved?.starts ?? []) {
    if (year - e[1] >= 10) continue;
    const list = recent.get(e[0]) ?? [];
    list.push(e);
    recent.set(e[0], list);
  }
  for (const table of tables) {
    let median: number | undefined;
    for (const club of table) {
      const { id, key, ordinary: [q,r] } = club;
      if (club.breakthrough && !saved?.breakthroughs?.some(e => e[0] === id && e[1] === completed))
        news.push([id, completed]);
      if (final || club.move === "out") continue;
      const past = recent.get(id) ?? [];
      let active = past.at(-1);
      if (!active || year > lastSeason(active)) {
        const kind = candidate(firstDraw(hashSeed(seed, mode, "club-events-v1", year, key)));
        if (!kind || (policy === "funding" && !funded(kind) && kind !== "withdrawal") || !available(kind, year, past)) continue;
        if (median === undefined && (kind === "takeover" || kind === "crisis")) {
          const values = table.map(t => t.ordinary[2]).sort((a,b) => a-b);
          median = (values[Math.floor(values.length / 2)]! + values[Math.floor((values.length - 1) / 2)]!) / 2;
        }
        if (!eligible(kind, club, table.length, median ?? 0)) continue;
        active = [id, year, kind];
        if ((kind === "investment" || kind === "project") && r >= 75 && r - q >= 10 &&
          (club.move === "up" || (club.previousTopHalf === false && club.position <= table.length / 2))) active.push(1);
        starts.push(active);
      }
      changes.set(id, installment(club, active[2], year - active[1]));
    }
  }
  if (!starts.length && !news.length) return { changes, events: saved };
  const events: ClubEvents = { version: 1, starts: [...saved?.starts ?? [], ...starts.sort((a,b) => a[0]-b[0])] };
  if (news.length || saved?.breakthroughs) events.breakthroughs = [...saved?.breakthroughs ?? [], ...news.sort((a,b) => a[0]-b[0])];
  return { changes, events };
}
