/**
 * A club's domestic cup and continental titles (issue #244), from the static file
 * src/data/honours/cups-continental.json: the club's titles in its country's main
 * cup and in the UEFA and CONMEBOL competitions. The league rows come from the Past
 * Winners files (clubHonours.ts); these are merged after them, in the order League,
 * Domestic cup, Continental.
 *
 * Accuracy first, as for the league rows: a club is found by its ESPN id; only when
 * no club in the file has that id does an exact folded name (in the same country) stand
 * in, and a name more than one club could be gets nothing. A competition in which the
 * club has no title has no row (a runner-up finish is not stored), and a club with no
 * row at all has no block from this file.
 */

import { fold } from "./winners.ts";
import type { ClubHonours, HonourRow } from "./clubHonours.ts";

const LANGS = ["en", "pt", "es"] as const;
export type Names = Record<(typeof LANGS)[number], string>;

export interface CupCompetition {
  group: "cup" | "continental";
  names: Names;
  /** The country a domestic cup belongs to (as the site's leagues spell it); a continental competition has none. */
  country?: string;
  sources: { url: string; use: string }[];
  /** An older competition whose seasons are counted in this one (the European Cup in the Champions League): its titles up to lastYear (the year of the final). */
  predecessor?: { name: Names; lastYear: number };
}

export interface CupTitles {
  titles: number;
  /** The seasons won, as the source writes them ("2019–20", or "2024" where it gives the year of the final). */
  titleSeasons: string[];
  lastTitle: string;
}

export interface CupClub {
  name: string;
  country: string;
  /** Competition id to its titles. */
  [competition: string]: CupTitles | string;
}

export interface CupHonoursData {
  retrievedAt: string;
  competitions: Record<string, CupCompetition>;
  clubs: Record<string, CupClub>;
}

const fail = (label: string, message: string): never => {
  throw new Error(`${label}: ${message}`);
};

/** Checks the file's shape and every count; throws a message naming the club and competition. */
export function parseCupHonours(raw: unknown, label: string): CupHonoursData {
  const data = raw as CupHonoursData;
  if (typeof data?.retrievedAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.retrievedAt)) fail(label, "retrievedAt must be a date");
  const competitions = data.competitions ?? fail(label, "no competitions");
  for (const [id, c] of Object.entries(competitions)) {
    if (c.group !== "cup" && c.group !== "continental") fail(label, `${id}: group must be cup or continental`);
    if (c.group === "cup" && !c.country) fail(label, `${id}: a domestic cup needs its country`);
    for (const lang of LANGS) if (typeof c.names?.[lang] !== "string" || c.names[lang].length === 0) fail(label, `${id}: no ${lang} name`);
    if (!Array.isArray(c.sources) || c.sources.length === 0 || c.sources.some((s) => !/^https:\/\//.test(s.url))) fail(label, `${id}: every competition needs a source URL`);
    if (c.predecessor) {
      for (const lang of LANGS) if (!c.predecessor.name?.[lang]) fail(label, `${id}: predecessor has no ${lang} name`);
      if (!Number.isInteger(c.predecessor.lastYear)) fail(label, `${id}: predecessor.lastYear must be a year`);
    }
  }
  for (const [id, club] of Object.entries(data.clubs ?? fail(label, "no clubs"))) {
    if (!/^\d+$/.test(id)) fail(label, `club key ${id} is not an ESPN id`);
    if (!club.name || !club.country) fail(label, `${id}: name and country are required`);
    for (const [key, value] of Object.entries(club)) {
      if (key === "name" || key === "country") continue;
      const comp = competitions[key] ?? fail(label, `${id} (${club.name}): unknown competition ${key}`);
      const t = value as CupTitles;
      if (comp.country && comp.country !== club.country) fail(label, `${id} (${club.name}): ${key} is a ${comp.country} cup`);
      if (!Number.isInteger(t.titles) || t.titles < 1) fail(label, `${id} (${club.name}): ${key} titles must be a positive integer`);
      if (!Array.isArray(t.titleSeasons) || t.titleSeasons.length !== t.titles) fail(label, `${id} (${club.name}): ${key} lists ${t.titleSeasons?.length} seasons for ${t.titles} titles`);
      if (t.lastTitle !== t.titleSeasons[t.titleSeasons.length - 1]) fail(label, `${id} (${club.name}): ${key} lastTitle is not the last season`);
    }
  }
  return data;
}

/** "2019–20" is written "2019/20"; a year stays as it is. */
export const cupSeasonLabel = (season: string) => season.replace(/[–-]/, "/");

/** The year a season label ends in: "1991–92" and "1992" are 1992. */
const endYear = (season: string): number => {
  const span = season.match(/^(\d{4})[–-](\d{2,4})$/);
  if (!span) return Number(season.match(/\d{4}/)?.[0]);
  const start = Number(span[1]);
  if (span[2]!.length === 4) return Number(span[2]);
  const end = Math.floor(start / 100) * 100 + Number(span[2]);
  return end < start ? end + 100 : end;
};

const nameIndexes = new WeakMap<CupHonoursData, Map<string, string[]>>();

/** The key of a club in the file: its id's; else its exact folded name's when one club of its country goes by it; else none. */
function keyFor(data: CupHonoursData, team: { id: number; name: string }, country: string): string | undefined {
  if (data.clubs[String(team.id)]) return String(team.id);
  let byName = nameIndexes.get(data);
  if (!byName) {
    byName = new Map();
    for (const [id, c] of Object.entries(data.clubs)) {
      const key = `${fold(c.name)}|${c.country}`;
      byName.set(key, [...(byName.get(key) ?? []), id]);
    }
    nameIndexes.set(data, byName);
  }
  const ids = byName.get(`${fold(team.name)}|${country}`);
  return ids && ids.length === 1 ? ids[0] : undefined;
}

/** The cup and continental rows of a club, continental after domestic, each in the file's competition order. */
export function cupHonourRows(data: CupHonoursData, team: { id: number; name: string }, country: string): HonourRow[] {
  const key = keyFor(data, team, country);
  if (key === undefined) return [];
  const club = data.clubs[key]!;
  if (club.country !== country) return [];
  const rows: HonourRow[] = [];
  for (const group of ["cup", "continental"] as const) {
    for (const [slug, comp] of Object.entries(data.competitions)) {
      const t = club[slug] as CupTitles | undefined;
      if (comp.group !== group || !t) continue;
      const older = comp.predecessor ? t.titleSeasons.some((s) => endYear(s) <= comp.predecessor!.lastYear) : false;
      rows.push({
        slug,
        name: comp.names.en,
        names: comp.names,
        group,
        titles: t.titles,
        runnerUps: null,
        thirds: null,
        lastTitle: cupSeasonLabel(t.lastTitle),
        predecessors: older ? [comp.predecessor!.name.en] : [],
        predecessorNames: older ? comp.predecessor!.name : undefined,
      });
    }
  }
  return rows;
}

/**
 * The club's league honours with its cup and continental rows after them (League, then Domestic cup, then Continental).
 * The league rows and the lead sentence stay as they are; a club with no league honour gets a lead from its most-titled
 * cup or continental competition (the continental one on a tie).
 */
export function mergeCupHonours(base: ClubHonours | undefined, cups: readonly HonourRow[]): ClubHonours | undefined {
  if (cups.length === 0) return base;
  if (base) return { rows: [...base.rows, ...cups], lead: base.lead };
  const rank = (r: HonourRow) => r.titles * 2 + (r.group === "continental" ? 1 : 0);
  const best = cups.reduce((top, r) => (rank(r) > rank(top) ? r : top));
  return { rows: [...cups], lead: { kind: "titles", slug: best.slug, name: best.name, count: best.titles, season: best.lastTitle, tiered: null, group: best.group as "cup" | "continental" } };
}
