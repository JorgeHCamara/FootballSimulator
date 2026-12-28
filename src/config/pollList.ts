import type { CompetitionCode, FlagCode } from "./leagues.ts";

// These ids identify both shared links and stored votes. A new season gets a new id.
// Home only needs the questions, never the club registry.
export const COUNTRY_NAMES = { "gb-eng": "England", de: "Germany", es: "Spain" } as const;

export const POLL_LIST = [
  { id: "premier-league-2026-27-best-fans", league: "Premier League", country: "gb-eng", code: "PL" },
  { id: "bundesliga-2026-27-best-fans", league: "Bundesliga", country: "de", code: "BL1" },
  { id: "la-liga-2026-27-best-fans", league: "LaLiga", country: "es", code: "PD" },
] as const satisfies readonly { id: string; league: string; country: FlagCode; code: CompetitionCode }[];
