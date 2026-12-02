import type { LeagueConfig } from "../config/leagues.ts";
import type { Team } from "../engine/types.ts";

/*
 * The sample leagues' clubs (src/lib/sampleLeague.ts): clearly fictional names, the same on every run. On their own so
 * that a module that only needs the names (My World's result card, src/lib/worldCardClub.ts) doesn't bring in the
 * sample leagues' games and cups.
 */

export const TOWNS = [
  "Northbridge", "Ashford Vale", "Kingsport", "Millbrook", "Redcastle", "Stonehaven",
  "Westmere", "Oakhurst", "Ravenford", "Silverton", "Eastwick", "Highcliff",
  "Lakeside", "Brightwater", "Thornbury", "Fairhaven", "Greywood", "Port Alder",
  "Elmstead", "Copperfield", "Marlow Heath", "Dunmore", "Westbury", "Hollowmere",
  "Kestrel Bay", "Ironbridge", "Cedar Falls", "Pinecrest", "Harborview", "Granite Ridge",
];
export const SUFFIXES = ["FC", "United", "City", "Athletic", "Rovers", "Wanderers", "Town", "Albion"];

export const hash = (text: string) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/** A sample league's clubs, numbered 1, 2, 3… */
export function sampleTeams(league: Pick<LeagueConfig, "code" | "teams" | "reserveTeams">): Team[] {
  const offset = hash(league.code) % TOWNS.length;
  return Array.from({ length: league.teams }, (_, i) => {
    const town = TOWNS[(offset + i) % TOWNS.length]!;
    // Leagues with reserve sides get two, so their promotion rules can be seen locally:
    // a prefix ("Jong ") gets a town, a full name ("Real Sociedad II") is used as is.
    const reserve = league.reserveTeams?.[i % league.reserveTeams.length];
    const name =
      reserve && i < 2 && (reserve.endsWith(" ") || i < league.reserveTeams!.length)
        ? reserve.endsWith(" ") ? `${reserve}${town}` : reserve
        : `${town} ${SUFFIXES[(offset + i * 3) % SUFFIXES.length]}`;
    return { id: i + 1, name, shortName: town, tla: town.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() };
  });
}
