// Server only. The registry seeds season one; all subsequent divisions come from fan results.
import { getLeagueByCode } from "./leagues.ts";
import { extraDivisions } from "./fanLeagueTeams.ts";
import { rosterTeams } from "../lib/clubRegistry.ts";
import { localCrest } from "../lib/crestImage.ts";
import { COUNTRIES, type Club, type Country, type League, type Season } from "../lib/fanLeagues.ts";

const FOUNDING_CODES = {
  ENG: ["PL", "ELC"],
  ESP: ["PD", "SD"],
  GER: ["BL1", "BL2"],
  ITA: ["SA", "SB"],
  FRA: ["FL1", "FL2"],
  POR: ["PPL", extraDivisions.POR],
  TUR: ["TSL", extraDivisions.TUR],
  NED: ["DED", "DJL"],
  BRA: ["BSA", "BSB"],
  ARG: ["ARG", "PN"],
  URU: ["URU", extraDivisions.URU],
  COL: ["COL", "COLB"],
} as const;

// Real-life exchanges between our two divisions, applied only at launch.
// The league simulators still use their original 2026 rosters.
const moves: Partial<Record<Country, { up: number[]; down: number[] }>> = {
  BRA: {
    up: [18127, 6270, 6272, 9973], // Novorizontino, Juventude, Fortaleza, Vila Nova
    down: [6086, 1936, 4936, 9318], // Botafogo, Internacional, Remo, Chapecoense
  },
  ARG: {
    up: [6756, 18260], // Godoy Cruz, Deportivo Madryn
    down: [9739, 19685], // Aldosivi, Estudiantes de Río Cuarto
  },
};

function seed(code: (typeof FOUNDING_CODES)[Country][number]): Club[] {
  if (typeof code !== "string") return code.clubs;
  const teams = rosterTeams(code, 2026);
  if (!teams.length) throw new Error(`Missing founding roster for ${code}`);
  return teams.map(({ id, name, shortName, tla, crest }) => {
    const badge = localCrest(crest);
    if (!badge) throw new Error(`Missing local crest for ${name}`);
    // Both Estudiantes clubs can reach the same division.
    return { id, name, shortName: id === 17352 ? "Estudiantes BA" : shortName, tla, crest: badge };
  });
}

const alphabetical = (a: Club, b: Club) => a.shortName.localeCompare(b.shortName, "en") || a.id - b.id;
const divisions = {} as Season["divisions"];
export const FAN_LEAGUES: League[] = COUNTRIES.map(country => {
  const [first, second] = FOUNDING_CODES[country];
  const originalTop = seed(first);
  const originalLower = seed(second);
  const { up, down } = moves[country] ?? { up: [], down: [] };
  const top = originalTop.filter(c => !down.includes(c.id)).concat(originalLower.filter(c => up.includes(c.id))).sort(alphabetical);
  const lower = originalLower.filter(c => !up.includes(c.id)).concat(originalTop.filter(c => down.includes(c.id))).sort(alphabetical);
  divisions[country] = [top.map(club => club.id), lower.map(club => club.id)];
  const league = getLeagueByCode(first)!;
  return {
    country,
    flag: league.flag,
    names: [league.name, typeof second === "string" ? getLeagueByCode(second)!.name : second.name],
    clubs: [...top, ...lower],
  };
});

export const INITIAL_SEASON: Season = { number: 1, startDay: null, divisions, points: {}, last: {} };

/** Only canonical numeric IDs from the fan roster may generate a club page or card. */
export function fanClub(id: string) {
  for (const { country, clubs } of FAN_LEAGUES) {
    const club = clubs.find(team => String(team.id) === id);
    if (club) return { club, country };
  }
}

/** Add new countries to earlier saves without resetting existing points or fan promotions. */
export function applyFoundingMoves(season: Season): Season {
  const seeded = { ...divisions, ...season.divisions };
  if (season.number === 1) {
    seeded.BRA = divisions.BRA;
    seeded.ARG = divisions.ARG;
  }
  return { ...season, divisions: seeded };
}
