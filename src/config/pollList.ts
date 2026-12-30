import type { CompetitionCode, FlagCode } from "./leagues.ts";

// These ids identify both shared links and stored votes. A new season gets a new id.
// Home only needs the questions, never the club registry.
export const COUNTRY_NAMES = { "gb-eng": "England", de: "Germany", es: "Spain", br: "Brazil" } as const;

export const POLL_LIST = [
  { id: "premier-league-2026-27-best-fans", league: "Premier League", season: "2026/27", country: "gb-eng", code: "PL" },
  { id: "bundesliga-2026-27-best-fans", league: "Bundesliga", season: "2026/27", country: "de", code: "BL1" },
  { id: "la-liga-2026-27-best-fans", league: "LaLiga", season: "2026/27", country: "es", code: "PD" },
  { id: "brasileirao-2027-best-fans", league: "Brasileirão", season: "2027", country: "br", code: "BSA" },
] as const satisfies readonly { id: string; league: string; season: string; country: FlagCode; code: CompetitionCode }[];
