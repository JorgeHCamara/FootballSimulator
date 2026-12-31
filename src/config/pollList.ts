import type { CompetitionCode, FlagCode } from "./leagues.ts";

// These ids identify both shared links and stored votes. A new season gets a new id.
// Home only needs the questions, never the club registry.
export const COUNTRY_NAMES = {
  "gb-eng": "England", "gb-sct": "Scotland", de: "Germany", es: "Spain", it: "Italy",
  fr: "France", pt: "Portugal", nl: "Netherlands", be: "Belgium", tr: "Turkey",
  gr: "Greece", at: "Austria", cz: "Czechia", dk: "Denmark", hu: "Hungary",
  lu: "Luxembourg", pl: "Poland", ch: "Switzerland", br: "Brazil", ar: "Argentina",
  cl: "Chile", co: "Colombia", uy: "Uruguay", py: "Paraguay", ec: "Ecuador",
  pe: "Peru", bo: "Bolivia", mx: "Mexico", us: "USA", ca: "Canada", sa: "Saudi Arabia",
  jp: "Japan", ma: "Morocco", ng: "Nigeria", gh: "Ghana", sn: "Senegal", nz: "New Zealand",
} as const satisfies Record<Exclude<FlagCode, "eu" | "conmebol" | "fifa">, string>;

const premierLeague = { league: "Premier League", season: "2026/27", country: "gb-eng", code: "PL" } as const;

export const LEAGUE_POLLS = [
  { kind: "fans", id: "premier-league-2026-27-best-fans", ...premierLeague },
  { kind: "fans", id: "bundesliga-2026-27-best-fans", league: "Bundesliga", season: "2026/27", country: "de", code: "BL1" },
  { kind: "fans", id: "la-liga-2026-27-best-fans", league: "LaLiga", season: "2026/27", country: "es", code: "PD" },
  { kind: "fans", id: "brasileirao-2027-best-fans", league: "Brasileirão", season: "2027", country: "br", code: "BSA" },
] as const satisfies readonly { kind: "fans"; id: string; league: string; season: string; country: FlagCode; code: CompetitionCode }[];

export const UNITED_POLL = {
  kind: "binary",
  id: "manchester-united-2026-27-relegation",
  ...premierLeague,
  subject: "Manchester United",
  clubId: 360,
  options: [{ id: 1, key: "yes" }, { id: 2, key: "no" }],
} as const;

export const POLL_LIST = [...LEAGUE_POLLS, UNITED_POLL] as const;
