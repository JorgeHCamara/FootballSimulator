import type { Country, Season } from "./fanLeagues.ts";

export const DAY = 86_400_000;
export const DAILY_NETWORK_LIMIT = 5;

export type CountrySupport = {
  today: number | null;
  /** False only when this network had already given today's weekly point to this club. */
  weeklyCounted?: boolean;
  streak: number;
  total: number;
  favorite: number;
};

/** Private response from /api/fan-leagues, including the current state on a conflict. */
export type FanState = {
  season: Season;
  history: Season[];
  support: Partial<Record<Country, CountrySupport>>;
  /** True only for a browser outside the five supporters on today's IP. */
  networkFull: boolean;
  /** Compatibility for open tabs running the previous per-country UI. */
  networkLimited: Country[];
  lastCountry: Country | null;
  now: number;
  error?: "point_already_given" | "stale" | "network_limit";
};
