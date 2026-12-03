import { WORLD_CLUBS } from "../data/worldClubs.ts";
import { sampleTeams } from "./sampleTeams.ts";
import { decodeWorldResult, SAMPLE_ID_STEP, type WorldSummary } from "./worldCard.ts";
import type { ClubInfo } from "./worldCardLayout.ts";
import { COUNTRY_LEAGUES, divisionConfig, LOWER_LEAGUE_CLUBS, type WorldCountry } from "./worldCountries.ts";

/*
 * The clubs a My World card names (PR #196's review, issue #214): only clubs of the site's own list of My World's
 * leagues (src/data/worldClubs.ts, `npm run world-clubs`), by their ids. Server-side only (the card and its page): the
 * list stays out of the game's bundle. With the sample data (FOOTSIMU_SAMPLE_DATA=1, the e2e build), the sample
 * leagues' clubs instead, the ones a world started there has.
 */

/**
 * The club's names, or undefined for an id that isn't a club of the country. With the sample data (clubs numbered
 * within each league, so one number is a club in each division) an id of `SAMPLE_ID_STEP` or more names the one the
 * summary meant: its number, and in the step which of the divisions that have it (in the pyramid's order).
 */
export function worldClub(country: WorldCountry, clubId: number): ClubInfo | undefined {
  if (process.env.FOOTSIMU_SAMPLE_DATA === "1") {
    const number = clubId % SAMPLE_ID_STEP;
    const nth = Math.floor(clubId / SAMPLE_ID_STEP);
    const teams = COUNTRY_LEAGUES[country].flatMap((division) => sampleTeams(divisionConfig(division)).filter((t) => t.id === number));
    const team = teams[nth];
    if (team) return { name: team.name, shortName: team.shortName, tla: team.tla };
    const lower = nth === 0 ? LOWER_LEAGUE_CLUBS[country].find((c) => c.espnId === clubId) : undefined;
    return lower ? { name: lower.name, shortName: lower.shortName, tla: lower.tla } : undefined;
  }
  const entry = WORLD_CLUBS[country]?.[clubId];
  return entry ? { name: entry[0], shortName: entry[1], tla: entry[2] } : undefined;
}

/** A summary with its clubs' names: the visitor's club, and every champion, cup winner and mover (by division, as an id can be numbered within one). */
export interface ResolvedSummary extends WorldSummary {
  club: ClubInfo;
  /** A league champion's or cup winner's club, in the summary's order (a new club or a cup side, id 0: none). */
  championClubs: (ClubInfo | undefined)[];
  cupClubs: (ClubInfo | undefined)[];
  upClubs: ClubInfo[][];
  downClubs: ClubInfo[][];
}

/** A link's summary with every club named, or undefined for a code that isn't one or names a club that isn't on the list (a 404). */
export async function resolveWorldResult(code: string): Promise<ResolvedSummary | undefined> {
  const s = decodeWorldResult(code);
  if (!s) return undefined;
  const info = worldClub(s.country, s.clubId);
  if (!info) return undefined;
  const club = { ...info, mine: true };
  // A mover: the club's names, the visitor's marked (it is drawn stronger, and always named).
  const named = (ids: number[]) => ids.map((id) => {
    const found = worldClub(s.country, id);
    return found && id === s.clubId ? { ...found, mine: true } : found;
  });
  const all = (list: (ClubInfo | undefined)[]) => list.every((c) => c !== undefined);
  const championClubs = s.champions.map((c) => (c.clubId === 0 ? undefined : worldClub(s.country, c.clubId)));
  const cupClubs = s.cups.map((c) => (c.clubId === 0 ? undefined : worldClub(s.country, c.clubId)));
  const upClubs = s.moves.map((m) => named(m.up));
  const downClubs = s.moves.map((m) => named(m.down));
  const known = (list: (ClubInfo | undefined)[], ids: number[]) => ids.every((id, i) => id === 0 || list[i]);
  if (!known(championClubs, s.champions.map((c) => c.clubId)) || !known(cupClubs, s.cups.map((c) => c.clubId)) || !upClubs.every(all) || !downClubs.every(all)) return undefined;
  return { ...s, club, championClubs, cupClubs, upClubs: upClubs as ClubInfo[][], downClubs: downClubs as ClubInfo[][] };
}
