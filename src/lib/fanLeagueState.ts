import type { Country, Season } from "./fanLeagues.ts";

export type CountrySupport = {
  today: number | null;
  streak: number;
  total: number;
  favorite: number;
};

/** Private response from /api/fan-leagues, including the current state on a conflict. */
export type FanState = {
  season: Season;
  history: Season[];
  support: Partial<Record<Country, CountrySupport>>;
  lastCountry: Country | null;
  now: number;
  error?: "point_already_given" | "stale";
};
