import { WORLD_CLUBS } from "../data/worldClubs.ts";
import { sampleTeams } from "./sampleTeams.ts";
import { decodeWorldResult, moveLower, type WorldSummary } from "./worldCard.ts";
import type { ClubInfo } from "./worldCardLayout.ts";
import { COUNTRY_LEAGUES, divisionConfig, LOWER_LEAGUE_CLUBS, type DivisionCode, type WorldCountry } from "./worldCountries.ts";

/*
 * The clubs a My World card names (PR #196's review, issue #214): only clubs of the site's own list of My World's
 * leagues (src/data/worldClubs.ts, `npm run world-clubs`), by their ids. Server-side only (the card and its page): the
 * list stays out of the game's bundle. With the sample data (FOOTSIMU_SAMPLE_DATA=1, the e2e build), the sample
 * leagues' clubs instead, the ones a world started there has.
 */

/** The club's names, or undefined for an id that isn't a club of the country. `divisions`: with the sample data (clubs numbered within each league) where to look first. */
export function worldClub(country: WorldCountry, clubId: number, divisions: readonly DivisionCode[] = []): ClubInfo | undefined {
  if (process.env.FOOTSIMU_SAMPLE_DATA === "1") {
    for (const division of [...divisions, ...COUNTRY_LEAGUES[country].filter((c) => !divisions.includes(c))]) {
      const team = sampleTeams(divisionConfig(division)).find((t) => t.id === clubId);
      if (team) return { name: team.name, shortName: team.shortName, tla: team.tla };
    }
    const lower = LOWER_LEAGUE_CLUBS[country].find((c) => c.espnId === clubId);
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
  const club = worldClub(s.country, s.clubId, [s.code]);
  if (!club) return undefined;
  const named = (ids: number[], divisions: readonly DivisionCode[]) => ids.map((id) => worldClub(s.country, id, divisions));
  const all = (list: (ClubInfo | undefined)[]) => list.every((c) => c !== undefined);
  const championClubs = s.champions.map((c) => (c.clubId === 0 ? undefined : worldClub(s.country, c.clubId, [c.code])));
  const cupClubs = s.cups.map((c) => (c.clubId === 0 ? undefined : worldClub(s.country, c.clubId)));
  const upClubs = s.moves.map((m) => named(m.up, [moveLower(m.upper) ?? m.upper]));
  const downClubs = s.moves.map((m) => named(m.down, [m.upper]));
  const known = (list: (ClubInfo | undefined)[], ids: number[]) => ids.every((id, i) => id === 0 || list[i]);
  if (!known(championClubs, s.champions.map((c) => c.clubId)) || !known(cupClubs, s.cups.map((c) => c.clubId)) || !upClubs.every(all) || !downClubs.every(all)) return undefined;
  return { ...s, club, championClubs, cupClubs, upClubs: upClubs as ClubInfo[][], downClubs: downClubs as ClubInfo[][] };
}
