import { unstable_cache } from "next/cache.js";
import type { LeagueConfig } from "../config/leagues.ts";
import type { Team } from "../engine/types.ts";
import { cacheScope, configFingerprint, ESPN_PARSER_VERSION, keyedByParts } from "./dataCacheKey.ts";
import { leagueDataKeepSeconds, noDataCache } from "./leagueData.ts";
import { loadReport, type LoadedReport } from "./oddsPage.ts";
import { bundledSnapshotsStamp, type Category } from "./oddsReports.ts";
import { publishedKeepSeconds, publishedTag } from "./publishedData.ts";
import { countRead } from "./requestScope.ts";
import { dataTag } from "./sharedOutlook.ts";

/*
 * A league's summary entries (issue #238): small, precomputed from the big ones, so a page that shows only a line of a
 * league reads one tiny entry instead of its data, its snapshots and the markers the report's read makes.
 *
 * The home page's "Latest odds" cards were the page's biggest reader: eight leagues' latest reports, each three data
 * cache reads (the snapshots, the league's data, the marker that tags a report with its league), 24 of the page's 34.
 * A card is the league's leader in the race the report follows, which only changes when the league's data or its
 * snapshots do, so it is kept as one entry per league ("league-summary").
 *
 * Fresh as the entries it summarises: it carries the league's data tag (the refresh job expires it with the league's
 * results: /api/revalidate/leagues) and the league's snapshots tag (a new round's publication expires it), and is kept
 * no longer than either (leagueDataKeepSeconds, publishedKeepSeconds). Its key says what it was made from: the summary's
 * own version (bump it when its shape changes), the ESPN parser's, the cache scope, the league's config, and the stamp of
 * the snapshots file this deployment was built with (a deployment that carries a newer file than the published one the
 * entry was made from reads a new entry, as the report page itself picks the fresher file). Nothing is made of a league
 * with no report or no clubs, or while one of its sources can't be read: that is looked at again on the next render, as
 * before, never kept.
 */

/** Bump when the shape of a summary changes. */
export const SUMMARY_VERSION = 1;

/** A league's latest report's leader, as the home page's card shows it (the league itself is added by the reader). */
export interface OddsCardEntry {
  round: number;
  /** The round's snapshot day ("2026-11-29"). */
  date: string;
  category: Category;
  team: Team;
  chance: number;
}

/** The leader of the race the report follows (as the odds hub shows it), or undefined for a report with none or a leader whose club isn't known. */
export function oddsCardEntry({ report, teams }: Pick<LoadedReport, "report" | "teams">): OddsCardEntry | undefined {
  const kind = report.lead.kind;
  const leader = [...report.rows].sort((a, b) => (b.values[kind]?.now ?? 0) - (a.values[kind]?.now ?? 0))[0];
  const chance = leader?.values[kind]?.now;
  const team = leader && teams.get(leader.teamId);
  if (!leader || chance === undefined || !team) return undefined;
  return { round: report.snapshot.round, date: report.snapshot.date, category: report.lead, team, chance };
}

/** The data cache entry of a league's odds-card summary: its key, its tags and how long it is kept. */
export function oddsCardSummary(league: Pick<LeagueConfig, "code">, config: unknown, snapshotsStamp: string, env: Record<string, string | undefined> = process.env) {
  return {
    key: ["league-summary", "odds-card", `v${SUMMARY_VERSION}`, `parser-${ESPN_PARSER_VERSION}`, cacheScope(env), league.code, configFingerprint(config, league.code), snapshotsStamp],
    tags: [dataTag(league.code), publishedTag("snapshots", league.code)],
    seconds: Math.min(leagueDataKeepSeconds(env), publishedKeepSeconds(env)),
  };
}

/** Nothing to keep: a league without a report, clubs or leader. Thrown inside the entry's loader, so nothing is stored for it. */
class NoCard extends Error {}

/**
 * The league's odds card from its summary entry, or undefined when it has none (no report yet, the league's data or
 * snapshots couldn't be read): then the full reads are made, as before, and nothing is stored.
 */
export async function readOddsCard(league: LeagueConfig, load: (slug: string) => Promise<LoadedReport | undefined> = loadReport): Promise<OddsCardEntry | undefined> {
  const make = async (): Promise<OddsCardEntry> => {
    const loaded = await load(league.slug);
    const entry = loaded && loaded.teams.size ? oddsCardEntry(loaded) : undefined;
    if (!entry) throw new NoCard();
    return entry;
  };
  const { key, tags, seconds } = oddsCardSummary(league, league, await bundledSnapshotsStamp(league.code));
  try {
    countRead("league-summary");
    return await unstable_cache(keyedByParts(make), key, { tags, revalidate: seconds })();
  } catch (error) {
    if (error instanceof NoCard) return undefined;
    if (noDataCache(error)) return make().catch((e: unknown) => (e instanceof NoCard ? undefined : Promise.reject(e)));
    throw error;
  }
}
