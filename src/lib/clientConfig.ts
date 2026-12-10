import type { ClientCup, CupConfig } from "../config/cups.ts";
import type { LeagueConfig } from "../config/leagues.ts";
import type { CupData } from "./cupData.ts";
import { packStrengths, type StrengthsInput } from "./strengthPack.ts";
import { packTeams, type TeamsInput } from "./teamPack.ts";

/*
 * A competition's config as a client component gets it (issue #238): everything the page already said in the
 * visitor's language, and everything only the server reads, stays out of the serialized props. A league page
 * carried all three languages' simulator names and "also known as" names, the ESPN feed (its slug, the abandoned
 * games whose score stood), the first-party source and the next season's dates, none of which the simulator reads
 * (the types keep it so: a client component typed with these can't reach them).
 */

export type ClientLeague = Omit<LeagueConfig, "simulatorName" | "aka" | "espn" | "espnOnly" | "firstParty" | "nextSeason">;

/** The league as the simulator and its tables read it. */
export function clientLeague(league: LeagueConfig): ClientLeague {
  const { simulatorName: _simulatorName, aka: _aka, espn: _espn, espnOnly: _espnOnly, firstParty: _firstParty, nextSeason: _nextSeason, ...rest } = league;
  return rest;
}

export type { ClientCup };

/** The cup as the cup simulator reads it. */
export function clientCup(cup: CupConfig): ClientCup {
  const { simulatorName: _simulatorName, aka: _aka, espn: _espn, nextSeason: _nextSeason, formats: _formats, worldEntrants: _worldEntrants, ...rest } = cup;
  return rest;
}

/** A cup's data as the cup simulator gets it: the clubs as one table (src/lib/teamPack.ts), the ratings as lists (src/lib/strengthPack.ts), no `source`. */
export interface ClientCupData {
  teams: TeamsInput;
  real: CupData["real"];
  entrants: CupData["entrants"];
  roundDates: CupData["roundDates"];
  divisions: CupData["divisions"];
  strengths: StrengthsInput;
  season: string;
  seasonKey: string;
}

/** `cup.slug` is the league page's address for the clubs of a cup: none of them has a page of its own (see packTeams). */
export function clientCupData(cup: Pick<CupConfig, "slug">, data: CupData): ClientCupData {
  const { teams, real, entrants, roundDates, divisions, strengths, season, seasonKey } = data;
  return { teams: packTeams(teams, cup.slug), real, entrants, roundDates, divisions, strengths: packStrengths(strengths), season, seasonKey };
}
