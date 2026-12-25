import { getLeagueByCode, type SiteLocale } from "../config/leagues.ts";
import { HISTORY_LEAGUES, type HistoryFile } from "./history.ts";
import { WEIGHTS, type QuizQuestion } from "./quiz.ts";

/*
 * The words and links under the daily quiz (issue #377): what the quiz is built from, the competitions of the day's
 * questions and where to go next. Pure: everything comes from the history the quiz already reads and the day's
 * questions, so the page reads nothing more.
 */

/**
 * The leagues with a Past Winners page (src/data/history/<slug>.json, src/lib/winnersData.ts), by slug. Kept here so
 * the quiz page doesn't read those files: a test checks it against them.
 */
export const PAST_WINNERS_SLUGS: readonly string[] = ["2-bundesliga", "brasileirao", "brasileirao-serie-b", "brasileirao-serie-c", "bundesliga", "championship", "la-liga", "ligue-1", "premier-league", "segunda-division", "serie-a"];

const pastWinnersOf = (slug: string) => (PAST_WINNERS_SLUGS.includes(slug) ? `/${slug}/past-winners` : undefined);

/** What the quiz's history covers: how many leagues, how many finished seasons, and the first season's year. */
export interface ArchiveStats {
  leagues: number;
  seasons: number;
  firstYear: number;
}

export function archiveStats(history: HistoryFile): ArchiveStats {
  const seasons = Object.values(history.leagues).filter((s) => s && s.length > 0);
  const years = seasons.flatMap((s) => s!.map((season) => season.year));
  return { leagues: seasons.length, seasons: years.length, firstYear: years.length > 0 ? Math.min(...years) : 0 };
}

/** One competition of the day's quiz, with where to read more: its simulator, and its archive or its latest odds. */
export interface QuizCompetition {
  code: string;
  name: string;
  /** Without the locale: "/premier-league". */
  simulator: string;
  /** Its Past Winners page, when a historical question is on it and it has one. */
  pastWinners?: string;
  /** Its latest odds report, when a live question is on it. */
  odds?: string;
}

/**
 * The competitions of the day's questions, once each, in the order they come up. Only the league: nothing of a
 * question's season, clubs or answer, so it gives nothing away.
 */
export function quizCompetitions(questions: readonly Pick<QuizQuestion, "kind" | "league">[]): QuizCompetition[] {
  const out = new Map<string, QuizCompetition>();
  for (const q of questions) {
    const league = getLeagueByCode(q.league);
    if (!league) continue;
    const entry = out.get(league.code) ?? { code: league.code, name: league.name, simulator: `/${league.slug}` };
    if (q.kind === "likelier") entry.odds = `/${league.slug}/odds`;
    else entry.pastWinners ??= pastWinnersOf(league.slug);
    out.set(league.code, entry);
  }
  return [...out.values()];
}

/** The quiz's leagues with a Past Winners page, those a language's visitors follow first (as the quiz weighs them). */
export function featuredArchives(locale: SiteLocale, count = 4): { code: string; name: string; path: string }[] {
  const weights = WEIGHTS[locale];
  return HISTORY_LEAGUES.flatMap((code) => {
    const league = getLeagueByCode(code);
    const path = league && pastWinnersOf(league.slug);
    return league && path ? [{ code, name: league.name, path, weight: weights[code] ?? 0 }] : [];
  })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, count)
    .map(({ code, name, path }) => ({ code, name, path }));
}
