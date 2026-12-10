/**
 * A club's honours, counted from the Past Winners history files and nothing
 * else: titles, runner-up finishes and third places in each competition of the
 * club's country that has a history file, and the season of its last title.
 *
 * Titles are counted as the Past Winners page counts them (one per champion row,
 * under the club as it is today), so a club's numbers here match the "Most
 * titles" there. A club is found by its ESPN id (the id its page uses); only when
 * no history placing has that id does an exact name match (folded, and only with
 * placings the history has no id for) stand in, and a name that more than one
 * club could be gets nothing: never a guess.
 */

import { clubKey, fold, seasonEndYear, type HistoryPlacing, type LeagueHistory } from "./winners.ts";

/** A competition's history, with the league it is a history of. */
export interface HonoursSource {
  slug: string;
  name: string;
  history: LeagueHistory;
  /** The tier of this competition (1 = top flight), for wording honours won in a predecessor; see src/config/honours.ts. */
  tier?: 1 | 2;
  /** The file's earlier competitions are presented as this league's own (the Brasileirão): none is a predecessor. */
  unified?: boolean;
}

export type HonourKind = "titles" | "runnerUp" | "third";

/** Where a row is listed: the league's own honours first, then the domestic cup, then the continental competitions (cupHonours.ts). */
export type HonourGroup = "league" | "cup" | "continental";

interface Tally {
  titles: number;
  runnerUps: number;
  thirds: number;
  /** The newest title as [startYear, endYear, season as the file has it]. */
  last: [number, number, string] | null;
  /** The predecessor competitions (not the league's own name) its counted seasons were played in, in the file's order. */
  predecessors: Set<string>;
  /** Whether each kind of finish has a season of a predecessor among those counted. */
  predecessorIn: Record<HonourKind, boolean>;
}

/** One competition's line in a club's honours. */
export interface HonourRow {
  slug: string;
  name: string;
  /** The row's group; a league row is "league". */
  group: HonourGroup;
  /** The name in each language, for a cup or continental competition (the league rows are named by the page as they always were). */
  names?: Record<"en" | "pt" | "es", string>;
  titles: number;
  /** A cup or continental row has no runner-up or third count: null. */
  runnerUps: number | null;
  thirds: number | null;
  /** "2003/04"; null when the club has no title here. */
  lastTitle: string | null;
  /** The predecessor competitions among the counted seasons ("Football League First Division"); empty for a row of the league's own name only. */
  predecessors: string[];
  /** The predecessor's name in each language, for a cup or continental row that counts titles of the older competition. */
  predecessorNames?: Record<"en" | "pt" | "es", string>;
}

/** The fact the lead sentence states: the club's best honour, in the first competition it has it in. */
export interface HonourLead {
  kind: HonourKind;
  slug: string;
  name: string;
  count: number;
  /** The season of the last title, for kind "titles"; else null. */
  season: string | null;
  /** When some counted season was a predecessor competition: the tier and country to word it by, not the league's current name. */
  tiered: { tier: 1 | 2; country: string } | null;
  /** "cup" or "continental" when the club has no league honour and the lead is its best cup or continental title; absent for a league lead. */
  group?: Exclude<HonourGroup, "league">;
}

export interface ClubHonours {
  rows: HonourRow[];
  lead: HonourLead;
}

interface CompetitionIndex {
  slug: string;
  name: string;
  country: string;
  tier: 1 | 2 | undefined;
  tallies: Map<string, Tally>;
}

export interface HonoursIndex {
  competitions: CompetitionIndex[];
  /** Every club key seen with an id, and the folded names those placings carry: to tell an id-less name from another club's. */
  idNames: Map<string, Set<number>>;
}

/** "2003-04" is written "2003/04" (a calendar-year season, "2025", stays as it is). */
export const seasonLabel = (season: string) => season.replace("-", "/");

/** Whether a season's competition is the league's own: its name, a section of it ("2. Bundesliga Nord"), or any name of a unified file. */
export const isOwnCompetition = (source: Pick<HonoursSource, "history" | "unified">, competition: string) =>
  source.unified === true || competition === source.history.league || competition.startsWith(`${source.history.league} `);

/** The index of a country's history files, in the order they should be listed (top flight first). */
export function buildHonoursIndex(sources: readonly HonoursSource[]): HonoursIndex {
  const idNames = new Map<string, Set<number>>();
  const competitions = sources.map((source): CompetitionIndex => {
    const tallies = new Map<string, Tally>();
    const tally = (p: HistoryPlacing, kind: HonourKind, competition: string) => {
      const key = clubKey(p);
      let t = tallies.get(key);
      if (!t) tallies.set(key, (t = { titles: 0, runnerUps: 0, thirds: 0, last: null, predecessors: new Set(), predecessorIn: { titles: false, runnerUp: false, third: false } }));
      if (p.footsimuId !== null) {
        const ids = idNames.get(fold(p.currentName)) ?? new Set<number>();
        ids.add(p.footsimuId);
        idNames.set(fold(p.currentName), ids);
      }
      if (!isOwnCompetition(source, competition)) {
        t.predecessors.add(competition);
        t.predecessorIn[kind] = true;
      }
      return t;
    };
    for (const s of source.history.seasons) {
      if (s.champion) {
        const t = tally(s.champion, "titles", s.competition);
        t.titles++;
        const end = seasonEndYear(s.season, s.startYear);
        if (!t.last || s.startYear > t.last[0] || (s.startYear === t.last[0] && end > t.last[1])) t.last = [s.startYear, end, s.season];
      }
      // A shared place (tiedWith) counts for every club in it.
      for (const p of s.runnerUp ? [s.runnerUp, ...(s.runnerUp.tiedWith ?? [])] : []) tally(p, "runnerUp", s.competition).runnerUps++;
      for (const p of s.third ? [s.third, ...(s.third.tiedWith ?? [])] : []) tally(p, "third", s.competition).thirds++;
    }
    return { slug: source.slug, name: source.name, country: source.history.country, tier: source.tier, tallies };
  });
  return { competitions, idNames };
}

/**
 * The keys a club's placings are under: its id's when any placing has that id,
 * else its exact (folded) name's when no other club could have it, else none.
 */
function keyFor(index: HonoursIndex, team: { id: number; name: string }): string | undefined {
  const byId = `espn:${team.id}`;
  if (index.competitions.some((c) => c.tallies.has(byId))) return byId;
  const name = fold(team.name);
  const ids = index.idNames.get(name);
  // Another club (with an id) goes by this name: a name alone can't say which one this is.
  if (ids && ids.size > 0) return undefined;
  const byName = `name:${name}`;
  return index.competitions.some((c) => c.tallies.has(byName)) ? byName : undefined;
}

/** A club's honours; undefined when it has no top-three finish in any of the files (or the country has none). */
export function clubHonours(index: HonoursIndex, team: { id: number; name: string }): ClubHonours | undefined {
  const key = keyFor(index, team);
  if (key === undefined) return undefined;
  const rows: HonourRow[] = [];
  const tallyOf = new Map<string, [CompetitionIndex, Tally]>();
  for (const c of index.competitions) {
    const t = c.tallies.get(key);
    if (!t || t.titles + t.runnerUps + t.thirds === 0) continue;
    rows.push({ slug: c.slug, name: c.name, group: "league", titles: t.titles, runnerUps: t.runnerUps, thirds: t.thirds, lastTitle: t.last ? seasonLabel(t.last[2]) : null, predecessors: [...t.predecessors] });
    tallyOf.set(c.slug, [c, t]);
  }
  if (rows.length === 0) return undefined;
  const titled = rows.find((r) => r.titles > 0);
  const second = rows.find((r) => r.runnerUps! > 0);
  const [kind, row, count]: [HonourKind, HonourRow, number] = titled ? ["titles", titled, titled.titles] : second ? ["runnerUp", second, second.runnerUps!] : ["third", rows[0]!, rows[0]!.thirds!];
  // A count that includes a predecessor competition is worded by the tier ("English top-flight champions"), never by the league's current name.
  const [c, t] = tallyOf.get(row.slug)!;
  let tiered: HonourLead["tiered"] = null;
  if (t.predecessorIn[kind]) {
    if (!c.tier) throw new Error(`${c.slug}: honours include a predecessor competition (${[...t.predecessors].join(", ")}) but the league has no tier in src/config/honours.ts`);
    tiered = { tier: c.tier, country: c.country };
  }
  return { rows, lead: { kind, slug: row.slug, name: row.name, count, season: kind === "titles" ? row.lastTitle : null, tiered } };
}
