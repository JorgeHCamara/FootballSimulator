import type { SiteLocale } from "../config/leagues.ts";
import type { Team } from "../engine/types.ts";
import { percent } from "./clubText.ts";

/** What the match page's verdict leads with (Match.verdict.*). */
export type VerdictLead = "favourite" | "slight" | "close" | "draw";

export interface Verdict {
  lead: VerdictLead;
  /** The favoured side, for "favourite" and "slight". */
  team?: "home" | "away";
}

interface VerdictInput {
  odds: { home: number; draw: number; away: number };
  scores: readonly { home: number; away: number; p: number }[];
  xg: { home: number; away: number };
  home: Pick<Team, "shortName">;
  away: Pick<Team, "shortName">;
}

/** Gaps between the two sides' win shares, in share points: under CLOSE it's too close to call, under SLIGHT a slight favourite. */
const CLOSE = 0.05;
const SLIGHT = 0.15;

/**
 * The match page's one-line verdict, from the raw outcome shares: a draw likelier than
 * either win; else the gap between the two wins (a tie is too close to call).
 * The gap is rounded to a millionth first, so 0.35 − 0.20 counts as 0.15, not 0.1499….
 */
export function matchVerdict({ odds }: Pick<VerdictInput, "odds">): Verdict {
  if (odds.draw > Math.max(odds.home, odds.away)) return { lead: "draw" };
  const gap = Math.round(Math.abs(odds.home - odds.away) * 1e6) / 1e6;
  if (gap < CLOSE) return { lead: "close" };
  const team = odds.home > odds.away ? "home" : "away";
  return { lead: gap < SLIGHT ? "slight" : "favourite", team };
}

/** The values of the verdict's two sentences (Match.verdict.* and Match.verdictScore). */
export function verdictValues({ scores, xg, home, away }: VerdictInput, verdict: Verdict, lang: SiteLocale) {
  const top = scores[0];
  return {
    team: verdict.team === "away" ? away.shortName : home.shortName,
    home: home.shortName,
    away: away.shortName,
    score: top ? `${top.home}–${top.away}` : "",
    p: top ? percent(top.p, lang) : "",
    homeXg: xg.home.toFixed(2),
    awayXg: xg.away.toFixed(2),
  };
}

/**
 * A club's name in the match page's H1: the full name always (shown from tablets up,
 * read by screen readers and search engines), and the short one shown on phones only
 * when it differs (else the full name is shown everywhere, once).
 */
export function h1Names(team: Pick<Team, "name" | "shortName">): { full: string; short?: string } {
  return team.shortName && team.shortName !== team.name ? { full: team.name, short: team.shortName } : { full: team.name };
}
