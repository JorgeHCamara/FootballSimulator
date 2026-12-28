import type { Country, Season } from "./fanLeagues.ts";

export const DAY = 86_400_000;
export const DAILY_NETWORK_LIMIT = 5;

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
  /** Only countries at capacity, never individual supporters or counts. */
  networkLimited: Country[];
  lastCountry: Country | null;
  now: number;
  error?: "point_already_given" | "stale" | "network_limit";
};
