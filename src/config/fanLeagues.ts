// Server only. The registry seeds season one; all subsequent divisions come from fan results.
import { getLeagueByCode } from "./leagues.ts";
import { extraDivisions } from "./fanLeagueTeams.ts";
import { clubById, rosterTeams } from "../lib/clubRegistry.ts";
import { localCrest } from "../lib/crestImage.ts";
import { COUNTRIES, CUPS, type Club, type Country, type League, type Season } from "../lib/fanLeagues.ts";

const FOUNDING_CODES = {
  ENG: ["PL", "ELC", "EL1"],
  ESP: ["PD", "SD"],
  GER: ["BL1", "BL2"],
  ITA: ["SA", "SB"],
  FRA: ["FL1", "FL2"],
  POR: ["PPL", extraDivisions.POR],
  TUR: ["TSL", extraDivisions.TUR],
  NED: ["DED", "DJL"],
  BRA: ["BSA", "BSB", "BSC"],
  ARG: ["ARG", "PN"],
  URU: ["URU", extraDivisions.URU],
  COL: ["COL", "COLB"],
} as const;

// Real-life exchanges between the top two divisions, applied only at launch.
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

// Brazil's 2027 opening tables. Subsequent moves are decided only by fan results.
function brazil2027(second: Club[], third: Club[]) {
  const toB = [21918, 20038, 20039, 20107]; // Maringá, Ferroviária, Santa Cruz, Inter de Limeira
  const toC = [9966, 17333, 6154, 3459]; // Avaí, Londrina, América-MG, Ponte Preta
  const toD = [64368, 20057]; // Confiança, Itabaiana
  const fromD = [9965, 6196, 6277, 900000027, 17325, 9460].map(id => {
    const club = clubById(id);
    const crest = localCrest(club?.crest);
    if (!club || !crest) throw new Error("Missing Série C club or crest " + id);
    return { id, name: club.name, shortName: club.shortName, tla: club.tla, crest };
  });
  return [
    second.filter(c => !toC.includes(c.id)).concat(third.filter(c => toB.includes(c.id))),
    third.filter(c => !toB.includes(c.id) && !toD.includes(c.id))
      .concat(second.filter(c => toC.includes(c.id)), fromD),
  ] as const;
}

// Retain old IDs for decoding saved points and supporter profiles even if
// a future registry no longer lists these teams.
export const reserveCountries = new Map<number, Country>([
  [131858, "ESP"], [20983, "ESP"],
  [901000002, "POR"], [901000008, "POR"], [901000009, "POR"],
  [10597, "NED"], [18748, "NED"], [9983, "NED"], [18278, "NED"],
]);

export function isReserveName(name: string) {
  const normalized = name.trim();
  // Willem II is named after the king.
  return !/^Willem II$/i.test(normalized) &&
    (/^Jong\b|(?:^|[\s-])(?:B|II)$|\bU[ -]?(?:21|23)\b|\bCelta Fortuna$/i.test(normalized));
}

function seed(code: (typeof FOUNDING_CODES)[Country][number], country: Country): Club[] {
  function eligible({ id, name, shortName }: Pick<Club, "id" | "name" | "shortName">) {
    if (isReserveName(name) || isReserveName(shortName)) reserveCountries.set(id, country);
    return !reserveCountries.has(id);
  }
  if (typeof code !== "string") return code.clubs.filter(eligible);
  const teams = rosterTeams(code, 2026);
  if (!teams.length) throw new Error(`Missing founding roster for ${code}`);
  return teams.filter(eligible).map(({ id, name, shortName, tla, crest }) => {
    const badge = localCrest(crest);
    if (!badge) throw new Error(`Missing local crest for ${name}`);
    // Both Estudiantes clubs can reach the same division.
    return { id, name, shortName: id === 17352 ? "Estudiantes BA" : shortName, tla, crest: badge };
  });
}

const alphabetical = (a: Club, b: Club) => a.shortName.localeCompare(b.shortName, "en") || a.id - b.id;
const divisions = {} as Season["divisions"];
export const FAN_LEAGUES: League[] = COUNTRIES.map(country => {
  const [first, second, third] = FOUNDING_CODES[country];
  const originalTop = seed(first, country);
  const originalLower = seed(second, country);
  const { up, down } = moves[country] ?? { up: [], down: [] };
  const top = originalTop.filter(c => !down.includes(c.id)).concat(originalLower.filter(c => up.includes(c.id))).sort(alphabetical);
  const secondTier = originalLower.filter(c => !up.includes(c.id)).concat(originalTop.filter(c => down.includes(c.id)));
  const thirdTier = third ? seed(third, country) : [];
  const [lower, bottom] = country === "BRA" ? brazil2027(secondTier, thirdTier) : [secondTier, thirdTier];
  lower.sort(alphabetical);
  bottom.sort(alphabetical);
  divisions[country] = [top.map(club => club.id), lower.map(club => club.id)];
  if (third) divisions[country].push(bottom.map(club => club.id));
  const league = getLeagueByCode(first)!;
  return {
    country,
    flag: league.flag,
    names: [league.name, typeof second === "string" ? getLeagueByCode(second)!.name : second.name, ...(third ? [getLeagueByCode(third)!.name] : [])],
    clubs: [...top, ...lower, ...bottom],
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
  // Append newly introduced tiers without undoing earlier fan promotions.
  for (const country of COUNTRIES) {
    const [top, lower, third] = seeded[country];
    if (!third && divisions[country][2]) {
      // A later two-tier save may already have Série C founders in A or B.
      const existing = new Set([...top, ...lower]);
      const newcomers = divisions[country].flat().filter(id => !existing.has(id));
      seeded[country] = [top, lower, newcomers];
    }
  }
  season = structuredClone({ ...season, divisions: seeded });
  for (const tiers of Object.values(season.divisions)) {
    for (const [index, tier] of tiers.entries()) {
      tiers[index] = tier.filter(id => !reserveCountries.has(id));
    }
  }
  for (const id of reserveCountries.keys()) {
    delete season.points[id];
    delete season.last[id];
    delete season.bonusPoints?.[id];
    delete season.roundPoints?.[id];
    for (const week of Object.values(season.weeks ?? {})) {
      delete week.points[id];
      delete week.last[id];
    }
  }
  if (season.entries) {
    for (const cup of CUPS) season.entries[cup] = season.entries[cup].filter(id => !reserveCountries.has(id));
  }
  return season;
}
