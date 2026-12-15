// Server/build only. Send individual Teams to the browser, never the catalogue.
import records from "../data/registry/clubs.json" with { type: "json" };
import rosters from "../data/registry/2026.json" with { type: "json" };
import { serieCClubId, serieCLocalId } from "./providerIds.ts";
import { competitionIds } from "../data/registry/competitions.ts";
import type { Team } from "../engine/types.ts";

export interface Club {
  id: number;
  country: string;
  name: string;
  shortName: string;
  tla: string;
  crest?: string;
  colors?: { primary: string; secondary: string; tertiary?: string };
  city?: string;
  founded?: number;
  stadium?: string;
  capacity?: number;
  careerQuality?: number;
}

type Code = keyof typeof competitionIds;
const clubs = new Map<number, Club>(records.map(c => [c.id, c]));
const seasons = new Map<number, typeof rosters>([[2026, rosters]]);
export const registrySeason = 2026;

export function clubById(id: number): Readonly<Club> | undefined {
  return clubs.get(id);
}

// The 2026 CBF import has its own number space. League fixtures, My World,
// links and old saves keep those numbers. Never resolve a bare 20043 as Maranhão.
export function registryId(code: Code, id: number): number {
  return code === "BSC" ? serieCClubId(id) : id;
}

export function clubIdsForSeason(competitionId: number, year: number): readonly number[] {
  return seasons.get(year)?.find(r => r.competitionId === competitionId)?.clubIds ?? [];
}

/** Numeric competition keys for joins. A cup appearance never changes the league. */
export function competitionsForClub(id: number, year: number): number[] {
  return (seasons.get(year) ?? []).filter(r => r.clubIds.includes(id)).map(r => r.competitionId);
}

function teamOf(c: Club, id: number): Team {
  return { id, name: c.name, shortName: c.shortName, tla: c.tla, ...(c.crest ? { crest: c.crest } : {}) };
}

export function rosterTeams(code: Code, year: number): Team[] {
  return clubIdsForSeason(competitionIds[code], year).map(id => {
    const club = clubs.get(id);
    if (!club) throw new Error(`Unknown club ${id} in ${code} ${year}`);
    return teamOf(club, code === "BSC" ? serieCLocalId(id) : id);
  });
}

/** Live draws can include new entrants. Keep their data and the provider's
 * exact fixture order. Never substitute a static roster for a live draw. */
export function registeredTeams(code: Code, teams: readonly Team[]): Team[] {
  return teams.map(team => {
    const club = clubById(registryId(code, team.id));
    if (!club) return team;
    const named = teamOf(club, team.id);
    if (!named.crest && team.crest) named.crest = team.crest;
    return named;
  });
}

// Preserve all IDs previously available to a career. The original file
// omitted Maranhão because Volos had already taken that number.
export function careerClubId(code: Code, id: number): number {
  return code === "BSC" && id === 20043 ? registryId(code, id) : id;
}

// football-data.org has an unrelated ID namespace. Keep its save keys;
// only attach metadata for an unambiguous match in the specified season.
export function footballDataTeams(code: Code, year: number, teams: Team[]): Team[] {
  const roster = rosterTeams(code, year);
  return teams.map(team => {
    const matches = roster.filter(c => c.name === team.name || c.shortName === team.shortName);
    return matches.length === 1 ? { ...matches[0]!, id: team.id } : team;
  });
}
