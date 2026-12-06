import { cache } from "react";
import { getLeagueBySlug, LEAGUES, type LeagueConfig } from "../config/leagues.ts";
import type { Fixture, Team, TeamId } from "../engine/types.ts";
import { hasClubPages } from "./clubs.ts";
import { unstable_cache } from "next/cache.js";
import { getLeagueData, getPastSeasonData, leagueDataKeepSeconds, noDataCache } from "./leagueData.ts";
import { dataTag } from "./sharedOutlook.ts";
import { isNotCached } from "./cacheOnly.ts";
import { keyedByParts } from "./dataCacheKey.ts";

/** A league's data that didn't load: the report without its games (undefined), except for a card's cache-only read, which then has nothing to draw (src/lib/cacheOnly.ts). */
const rethrowNotCached = (error: unknown): undefined => {
  if (isNotCached(error)) throw error;
  return undefined;
};
import { ARCHIVE_KEEP_SECONDS, pastRound, readArchivedRound } from "./oddsArchive.ts";
import { seasonSettled, sitemapReportRounds } from "./indexPolicy.ts";
import { buildReport, latestReportPath, readSnapshots, reportGames, reportPath, seasonReports, type OddsReport } from "./oddsReports.ts";
import { countRead } from "./requestScope.ts";

export interface LoadedReport {
  league: LeagueConfig;
  report: OddsReport;
  /** The games played between the report's snapshot and the one before (results for its sentences); none when the league's data didn't load. */
  games: Fixture[];
  /** Every club in the report, by id (last season's too, for an older season's report). */
  teams: Map<TeamId, Team>;
  /** Is it the season's latest report? */
  latest: boolean;
  /** The season's latest round (where a round's page stands in the index window, src/lib/indexPolicy.ts). */
  latestRound: number;
  /** The league's season is settled (src/lib/indexPolicy.ts: seasonSettled), from the live data the latest report reads; false for a past round. */
  seasonOver: boolean;
}

/**
 * Tags a report read from the league's live data with the league's data tag,
 * and keeps it no longer than the data (leagueDataKeepSeconds): a tiny entry
 * read on every such render. The data's own read does both, except when the
 * render reuses another's read in flight, which tags only the other page;
 * the past rounds' route is otherwise kept for 30 days (oddsArchive.ts).
 */
async function markLiveReport(code: string): Promise<void> {
  try {
    countRead("odds-live-report");
    await unstable_cache(keyedByParts(async () => code), ["odds-live-report", code], { tags: [dataTag(code)], revalidate: leagueDataKeepSeconds() })();
  } catch (error) {
    if (!noDataCache(error)) throw error;
  }
}

/**
 * A league's report for a round (its latest without one), or undefined: an
 * unknown league, one without reports, or a round with none. Shared by the
 * page, its metadata and its card within a request.
 *
 * A past round (any but the season's latest) is read from its archive entry
 * (src/lib/oddsArchive.ts), not from the league's live data, so new results
 * don't rebuild it; the latest report, and a round the archive can't place,
 * read the live data as before.
 */
export const loadReport = cache(async (leagueSlug: string, round?: number): Promise<LoadedReport | undefined> => {
  const league = getLeagueBySlug(leagueSlug);
  if (!league || !hasClubPages(league)) return undefined;
  if (round !== undefined) {
    // A past round's page is kept as long as its archive entry: it accepts snapshots read that long ago (a new
    // round's publication expires them, and it, at once).
    const past = pastRound(league, await readSnapshots(league.code, { keep: ARCHIVE_KEEP_SECONDS }), round);
    const archived = past && (await readArchivedRound(league, past.report));
    if (past && archived) return { league, report: past.report, games: archived.games, teams: new Map(archived.teams.map((t) => [t.id, t])), latest: false, latestRound: past.season.snapshots.at(-1)!.round, seasonOver: false };
  }
  const [file, data] = await Promise.all([readSnapshots(league.code), getLeagueData(league).catch(rethrowNotCached), markLiveReport(league.code)]);
  const season = seasonReports(file, data?.seasonKey);
  if (!season) return undefined;
  const report = buildReport(league, season, round);
  if (!report) return undefined;
  const teams = new Map((data?.teams ?? []).map((t) => [t.id, t]));
  // An older season's report: its clubs that have left the league since.
  const missing = report.rows.some((r) => !teams.has(r.teamId));
  if (missing && data?.seasonYear !== undefined) {
    const past = await getPastSeasonData(league, data.seasonYear - 1);
    for (const t of past?.teams ?? []) if (!teams.has(t.id)) teams.set(t.id, { ...t, slug: undefined, page: undefined } as Team);
  }
  const latestRound = season.snapshots.at(-1)!.round;
  return { league, report, games: data ? reportGames(report, data) : [], teams, latest: report.snapshot.round === latestRound, latestRound, seasonOver: Boolean(data && seasonSettled(league, data)) };
});

/**
 * The sitemap's report addresses (without the locale), each with its round's day: each league's latest-report page
 * (/{league}/odds), and the rounds before it that stay indexable (src/lib/indexPolicy.ts: not the latest round's own
 * page, the /odds page's twin, nor older rounds or the season's first report).
 */
export async function reportPaths(leagues: readonly LeagueConfig[] = LEAGUES.filter(hasClubPages)): Promise<{ latest: { path: string; date: string }[]; rounds: { path: string; date: string }[] }> {
  const latest: { path: string; date: string }[] = [];
  const rounds: { path: string; date: string }[] = [];
  await Promise.all(
    leagues.map(async (league) => {
      const season = seasonReports(await readSnapshots(league.code));
      if (!season) return;
      // The season's first report has no changes (noindex): left out, as is the latest page while it's the only one.
      if (season.snapshots.length > 1) latest.push({ path: latestReportPath(league), date: season.snapshots.at(-1)!.date });
      const listed = new Set(sitemapReportRounds(season.snapshots.map((s) => s.round)));
      for (const s of season.snapshots) if (listed.has(s.round)) rounds.push({ path: reportPath(league, s.round), date: s.date });
    }),
  );
  return { latest, rounds };
}

/** The hub's list: each league with reports, its latest round and its leader in the race the reports follow. */
export async function latestReports(): Promise<LoadedReport[]> {
  const loaded = await Promise.all(LEAGUES.filter(hasClubPages).map((l) => loadReport(l.slug).catch(() => undefined)));
  return loaded.flatMap((r) => (r ? [r] : []));
}
