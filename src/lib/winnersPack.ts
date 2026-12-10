import type { WinnerClub, WinnerFormat, WinnerRow, WinnerStatus } from "./winners.ts";

/**
 * A league's past winners as the league page sends them (issue #257: the whole history in its Past Winners view):
 * each club once (its key, id, current name, crest and code), each text once, and every season as a short array of
 * indexes. The Premier League's 138 seasons come to about a sixth of their size as objects.
 */
export interface PackedWinners {
  /** Clubs: [key, id, current name, crest, code]. */
  c: [string, number | null, string, string | null, string | null][];
  /** Texts: competitions, tournaments, notes and the names clubs went by. */
  s: string[];
  /** Seasons: [season, start, end, status, format, competition, tournament, notes, champion, runner-up, third, stripped, world, id]. */
  r: PackedRow[];
}

/** A placing: [club, points, the name it went by (a text, -1: its current name), the clubs level with it]. */
type PackedPlace = [number, number | null, number, PackedPlace[]?];
/** -1: no placing; 0: none recorded (stripped, absent). */
type PackedRow = [string, number, number, WinnerStatus, WinnerFormat, number, number, number[], PackedPlace | -1, PackedPlace | -1, PackedPlace | -1, PackedPlace | -1 | 0, 0 | 1, string?];

/** The rows, packed (see PackedWinners). */
export function packWinners(rows: readonly WinnerRow[]): PackedWinners {
  const c: PackedWinners["c"] = [];
  const clubs = new Map<string, number>();
  const s: string[] = [];
  const texts = new Map<string, number>();
  const text = (v: string) => {
    let i = texts.get(v);
    if (i === undefined) texts.set(v, (i = s.push(v) - 1));
    return i;
  };
  const place = (club: WinnerClub): PackedPlace => {
    const id = JSON.stringify([club.key, club.id, club.currentName, club.crest, club.tla]);
    let i = clubs.get(id);
    if (i === undefined) clubs.set(id, (i = c.push([club.key, club.id, club.currentName, club.crest, club.tla]) - 1));
    const out: PackedPlace = [i, club.points, club.name === club.currentName ? -1 : text(club.name)];
    if (club.tiedWith) out.push(club.tiedWith.map(place));
    return out;
  };
  const maybe = (club: WinnerClub | null) => (club ? place(club) : -1);
  const r = rows.map((row): PackedRow => {
    const out: PackedRow = [
      row.season,
      row.startYear,
      row.endYear,
      row.status,
      row.format,
      text(row.competition),
      row.tournament === null ? -1 : text(row.tournament),
      row.notes.map(text),
      maybe(row.champion),
      maybe(row.runnerUp),
      maybe(row.third),
      row.stripped === undefined ? 0 : maybe(row.stripped),
      row.world ? 1 : 0,
    ];
    if (row.id !== row.season) out.push(row.id);
    return out;
  });
  return { c, s, r };
}

/** Packed rows as they were (rows already unpacked pass through as they are). */
export function unpackWinners(packed: PackedWinners | readonly WinnerRow[]): WinnerRow[] {
  if (Array.isArray(packed)) return packed as WinnerRow[];
  const { c, s, r } = packed as PackedWinners;
  const club = ([i, points, name, tied]: PackedPlace): WinnerClub => {
    const [key, id, currentName, crest, tla] = c[i]!;
    const out: WinnerClub = { key, id, name: name === -1 ? currentName : s[name]!, currentName, crest, tla, points };
    if (tied) out.tiedWith = tied.map(club);
    return out;
  };
  const maybe = (p: PackedPlace | -1) => (p === -1 ? null : club(p));
  return r.map(([season, startYear, endYear, status, format, competition, tournament, notes, champion, runnerUp, third, stripped, world, id]) => {
    const row: WinnerRow = {
      id: id ?? season,
      season,
      startYear,
      endYear,
      tournament: tournament === -1 ? null : s[tournament]!,
      status,
      competition: s[competition]!,
      format,
      notes: notes.map((n) => s[n]!),
      champion: maybe(champion),
      runnerUp: maybe(runnerUp),
      third: maybe(third),
      world: world === 1,
    };
    if (stripped !== 0) row.stripped = maybe(stripped);
    return row;
  });
}
