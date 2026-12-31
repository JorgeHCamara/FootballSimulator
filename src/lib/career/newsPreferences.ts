import { continentOf } from "../../config/continents.ts";
import type { CareerData } from "./data.ts";
import type { CareerState } from "./game.ts";

export type NewsCountries = "all" | string[];

export interface NewsPreferences {
  /** The last country the agent asked about, even if the player excluded it. */
  clubCountry: string;
  countries: NewsCountries;
}

export function defaultNewsCountries(data: CareerData, clubCountry: string): string[] {
  const region = continentOf(clubCountry);
  return data.countries.filter(country => continentOf(country) === region);
}

/** Use the season just played. A released player may already have no club. */
export function newsClubCountry(data: CareerData, state: CareerState): string | undefined {
  const year = state.blocks.at(-1)?.seasons.at(-1);
  return year && data.league.get(year.league)?.country;
}

export function needsNewsPicker(data: CareerData, state: CareerState): boolean {
  const country = newsClubCountry(data, state);
  return !state.pendingTournament && country !== undefined && country !== state.news?.clubCountry;
}
