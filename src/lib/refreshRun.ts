import { berthConfig } from "../config/berths.ts";
import { CUPS, type CupConfig } from "../config/cups.ts";
import { LEAGUES, type LeagueConfig } from "../config/leagues.ts";
import { berthsKey, berthTag, currentBerths, storedBerths } from "./berthData.ts";
import type { BerthHolder, BerthSources } from "./berthHolders.ts";
import { archiveTag } from "./archiveTag.ts";
import { hasClubPages } from "./clubs.ts";
import { cachedCupDraw, cupSeasonLabel, freshCupDraw, type CupDraw } from "./cupData.ts";
import { cupChange, cupPlan, cupSource, cupTag, type CupCheckWhy } from "./cupRefresh.ts";
import { ESPN_TIMEOUT_MS, fetchEspnDays, type EspnEvent } from "./espn.ts";
import { freshLeagueData, getLeagueBase, type LeagueData } from "./leagueData.ts";
import { activeSpan, refreshPlan, refreshReason, scoreboardVerdict, type CheckWhy, type RefreshReason } from "./leagueRefresh.ts";
import { parsePublications, publicationState, publishedSource, publishedTag, type PublicationState, type PublishedSource } from "./publishedData.ts";
import { matchSettledTag, settledFactsChanged } from "./settledMatch.ts";
import { dataTag, outlookTag } from "./sharedOutlook.ts";

/*
 * What /api/revalidate/leagues does on a run (src/app/api/revalidate/leagues/route.ts
 * is only its door: the token, the parameters, the answer). Kept here, with
 * what it reads and expires passed in, so the tests can run it: which tags a
 * changed league expires, and that an announced publication expires its own
 * file's tags and nothing else.
 */

/** Expires a tag at once (`revalidateTag(tag, { expire: 0 })` in the route). */
export type Expire = (tag: string) => void;

/** Leagues checked at once (each: the cached copy and one fresh ESPN load). */
const AT_ONCE = 6;

export interface RefreshDeps {
  expire: Expire;
  /** The cached copy the pages are built from (getLeagueData). */
  cached?: (league: LeagueConfig) => Promise<LeagueData | undefined>;
  /** ESPN's data now, past every cache (freshLeagueData). */
  fresh?: (league: LeagueConfig) => Promise<LeagueData | undefined>;
  /** The small feed: the scoreboard's events between two times (fetchEspnDays). */
  scoreboard?: (slug: string, from: number, to: number) => Promise<EspnEvent[]>;
  now?: number;
  /** A league's berths as the cached cup and Libertadores data say now (currentBerths). */
  berthsNow?: (league: LeagueConfig, data: LeagueData, preloaded?: BerthSources) => Promise<{ holders: BerthHolder[]; complete: boolean } | undefined>;
  /** The complete copy its pages read (storedBerths). */
  berthsKept?: (league: LeagueConfig, data: LeagueData) => Promise<BerthHolder[]>;
  /** A cup's cached draw, read cache-only (cachedCupDraw); undefined when it isn't cached. */
  cupCached?: (cup: CupConfig) => Promise<CupDraw | undefined>;
  /** A cup's draw from ESPN now, past every cache (freshCupDraw); undefined when ESPN can't be read. */
  cupFresh?: (cup: CupConfig) => Promise<CupDraw | undefined>;
  /** The cups to look at (every cup by default). */
  cups?: readonly CupConfig[];
}

export interface CupRefreshResult {
  cup: string;
  reason: RefreshReason;
  why: CupCheckWhy;
  via?: "scoreboard" | "season";
}

export interface RefreshResult {
  league: string;
  reason: RefreshReason;
  why: CheckWhy;
  via?: "scoreboard" | "season";
  /** A settled game's own facts changed (a correction): its league's settled match pages were expired. */
  settled?: boolean;
}

/**
 * Every domestic league's check (`only`: one league's), a few at a time: only
 * the leagues that need it are compared with ESPN (refreshPlan), a league with
 * a game near through the small feed first (scoreboardVerdict), and a league
 * whose data changed has its data and outlook tags expired at once.
 */
export async function refreshLeagues({ only, full }: { only?: string; full?: boolean }, deps: RefreshDeps) {
  // Both sides without the league's stored xG: it's the same entry on both, so it never decides the comparison
  // (attachXg adds a game's xG only with its result, which differs first), and reading it cost a data-cache read
  // per xG league on every run, two when its season was downloaded. New xG reaches the pages through its own
  // publication (announcePublications), as before.
  const cachedOf = deps.cached ?? ((league: LeagueConfig) => getLeagueBase(league).catch(() => undefined));
  const freshOf = deps.fresh ?? ((league: LeagueConfig) => freshLeagueData(league, { xg: false }));
  const scoreboard = deps.scoreboard ?? ((slug: string, from: number, to: number) => fetchEspnDays(slug, from, to, { cache: "no-store", timeoutMs: ESPN_TIMEOUT_MS, perf: true }));
  const leagues = LEAGUES.filter((l) => hasClubPages(l) && (!only || l.code === only));
  const now = deps.now ?? Date.now();
  const results: RefreshResult[] = [];
  const check = async (league: LeagueConfig) => {
    const cached = await cachedOf(league);
    const plan = refreshPlan(league, cached, now, Boolean(full) || Boolean(only));
    if (!plan.check) {
      results.push({ league: league.code, reason: plan.why === "own-data" ? "unchanged" : "skipped", why: plan.why });
      return;
    }
    // A game near, nothing else due: the small feed first. Only "the same games, times and results" ends the
    // check here; a difference, or a feed that can't be read, goes on to the season's download on this same run.
    if (plan.scoreboardFirst && cached && league.espn) {
      const span = activeSpan(now);
      const events = await scoreboard(league.espn.slug, span.from, span.to).catch((error: unknown) => {
        console.warn(`${league.code}: no ESPN scoreboard, checking the season:`, error);
        return undefined;
      });
      if (events && scoreboardVerdict(cached, events, now, league.espn.resultsStand) === "same") {
        results.push({ league: league.code, reason: "unchanged", why: plan.why, via: "scoreboard" });
        return;
      }
    }
    const fresh = await freshOf(league);
    const reason = refreshReason(cached, fresh);
    if (reason === "changed") {
      // Expired at once, not served stale while it refreshes: a page rebuilt from a stale copy of the league's
      // data would keep the old results for hours (the copy and the pages are kept that long, see keptEspn).
      // The next visit to each page waits for its rebuild instead. Next's advice for an invalidation from
      // outside a Server Action (a webhook, a cron job).
      // Not the league's card tag (cardTag): the cards follow from their own snapshots, taken again within a day
      // (src/lib/cardSnapshot.ts), so a result never makes every card of the league be drawn again.
      deps.expire(dataTag(league.code));
      deps.expire(outlookTag(league.code));
    }
    // Settled match pages (src/lib/settledMatch.ts) don't follow the league: only a correction of a settled game
    // itself (its score, date or clubs) expires them, whatever else changed. Compared on every season downloaded:
    // a club corrected on a game isn't something refreshVersion counts.
    const settled = settledFactsChanged(cached, fresh, now);
    if (settled) deps.expire(matchSettledTag(league.code));
    results.push({ league: league.code, reason, why: plan.why, via: "season", ...(settled ? { settled: true } : {}) });
  };
  for (let i = 0; i < leagues.length; i += AT_ONCE) await Promise.all(leagues.slice(i, i + AT_ONCE).map(check));
  const refreshed = results.filter((r) => r.reason === "changed").map((r) => r.league);
  // `fetched`: seasons downloaded; `scoreboards`: leagues the small feed cleared on its own.
  const fetched = results.filter((r) => r.via === "season").length;
  const scoreboards = results.filter((r) => r.via === "scoreboard").length;
  // The cups, after the leagues (a cup's berths are worked out from the draws it has just found).
  const cups = await refreshCups({ ...(only ? { only } : {}), ...(full ? { full } : {}) }, deps, now);
  const berths = await refreshBerths(leagues, cachedOf, deps, cups.draws);
  return { checked: results.length, fetched, scoreboards, refreshed, berths, results, cups: cups.summary };
}

/**
 * Every cup's check (`only`: one cup's code, and no cup at all when it names a league): a cup with a game near, under
 * way or just over is compared with ESPN (cupPlan), through the small feed first and its draw downloaded only when
 * that differs; when the draw or a result changed, its `cup:{code}` tag is expired at once, so every page and entry
 * that reads the cup (its own pages, My World's start for it, /api/next-round, the berths read from it) is built
 * again from the new draw on its next visit. Without a cached draw there is nothing to compare. Returns the summary
 * for the route's answer and the fresh draws of the cups that changed (for the berths, whose cache entry is now
 * expired and so can't be read until a page loads it).
 */
async function refreshCups({ only, full }: { only?: string; full?: boolean }, deps: RefreshDeps, now: number) {
  const cachedOf = deps.cupCached ?? cachedCupDraw;
  const freshOf = deps.cupFresh ?? freshCupDraw;
  const scoreboard = deps.scoreboard ?? ((slug: string, from: number, to: number) => fetchEspnDays(slug, from, to, { cache: "no-store", timeoutMs: ESPN_TIMEOUT_MS, perf: true }));
  const cups = (deps.cups ?? CUPS).filter((c) => !only || c.code === only);
  const results: CupRefreshResult[] = [];
  const draws = new Map<string, CupDraw>();
  const check = async (cup: CupConfig) => {
    const cached = await cachedOf(cup);
    const plan = cupPlan(cached, now, Boolean(full) || Boolean(only));
    if (!plan.check || !cached) {
      results.push({ cup: cup.code, reason: "skipped", why: plan.why });
      return;
    }
    if (plan.scoreboardFirst) {
      const span = activeSpan(now);
      const events = await scoreboard(cup.espn.slug, span.from, span.to).catch((error: unknown) => {
        console.warn(`${cup.code}: no ESPN scoreboard, checking the season:`, error);
        return undefined;
      });
      if (events && scoreboardVerdict(cupSource(cached), events, now) === "same") {
        results.push({ cup: cup.code, reason: "unchanged", why: plan.why, via: "scoreboard" });
        return;
      }
    }
    const fresh = await freshOf(cup);
    const reason = cupChange(cached, fresh);
    if (reason === "changed" && fresh) {
      deps.expire(cupTag(cup));
      draws.set(cup.code, fresh);
    }
    results.push({ cup: cup.code, reason, why: plan.why, via: "season" });
  };
  for (let i = 0; i < cups.length; i += AT_ONCE) await Promise.all(cups.slice(i, i + AT_ONCE).map(check));
  const summary = {
    checked: results.length,
    fetched: results.filter((r) => r.via === "season").length,
    scoreboards: results.filter((r) => r.via === "scoreboard").length,
    refreshed: results.filter((r) => r.reason === "changed").map((r) => r.cup),
    results,
  };
  return { summary, draws };
}

/**
 * The complete copy of the berths a league's pages read (storedBerths) against what the cached cup and Libertadores data say now
 * (currentBerths, cache-only: no ESPN): when the holders differ (a Copa do Brasil semi-final or final decided, the
 * Libertadores final played, or the pages' copy worked out before that data was cached), the league's berth tag is
 * expired, so every page that reads them, in every language, gets the new ones on its next visit. Not the league's
 * data tag: its season isn't downloaded again for this. Nothing is compared when the cup's or the Libertadores' data
 * isn't cached (it would read as "no berths"); the next run tries again. A cup that refreshCups has just found changed
 * (its tag expired, so not cached now) is read from the draw that run downloaded. Returns the leagues whose berths changed.
 */
async function refreshBerths(leagues: readonly LeagueConfig[], cachedOf: (league: LeagueConfig) => Promise<LeagueData | undefined>, deps: RefreshDeps, freshCups: ReadonlyMap<string, CupDraw> = new Map()): Promise<string[]> {
  const now = deps.berthsNow ?? currentBerths;
  const changed: string[] = [];
  for (const league of leagues.filter((l) => berthConfig(l.code))) {
    const data = await cachedOf(league).catch(() => undefined);
    if (!data) continue;
    // A cup this run found changed was just expired, so it isn't in the cache to read: its fresh draw stands in for it.
    const cupCode = berthConfig(league.code)?.cup?.code;
    const draw = cupCode ? freshCups.get(cupCode) : undefined;
    const cup = cupCode ? CUPS.find((c) => c.code === cupCode) : undefined;
    const preloaded: BerthSources = draw && cup ? { cup: { season: cupSeasonLabel(cup, draw.year), teams: draw.teams, real: draw.real } } : {};
    const found = await now(league, data, preloaded).catch(() => undefined);
    if (!found?.complete) continue;
    const kept = deps.berthsKept ? await deps.berthsKept(league, data) : await storedBerths(league, data, found.holders);
    if (berthsKey(found.holders) === berthsKey(kept)) continue;
    deps.expire(berthTag(league.code));
    changed.push(league.code);
  }
  return changed;
}

/**
 * Files the daily job announces (`publish=snapshots:PL:<sha256>,xg:PL:<sha256>`):
 * each checked at the source by its fingerprint first, then its own tags
 * expired (new snapshots: also the league's archive tag). No league data read,
 * no other league touched.
 */
export async function announcePublications(param: string, deps: { expire: Expire; source?: PublishedSource | undefined; fetcher?: typeof fetch }) {
  const source = "source" in deps ? deps.source : publishedSource();
  const files = await Promise.all(parsePublications(param).map(async (p) => ({ ...p, state: await publicationState(p, source, deps.fetcher) })));
  for (const { kind, code, state } of files) {
    if (state !== "published") continue;
    deps.expire(publishedTag(kind, code));
    if (kind === "snapshots") deps.expire(archiveTag(code));
  }
  const named = (state: PublicationState) => files.filter((f) => f.state === state).map((f) => `${f.kind}:${f.code}`);
  return { published: named("published"), pending: named("pending"), unavailable: named("unavailable"), source: source?.base ?? null };
}

/** `archive=PL` (a list, or `all`): those leagues' past-round reports, worked out again on their next visit. */
export function expireArchives(param: string, expire: Expire): string[] {
  const wanted = param.toUpperCase().split(",").map((c) => c.trim());
  const codes = LEAGUES.filter((l) => hasClubPages(l) && (wanted.includes("ALL") || wanted.includes(l.code))).map((l) => l.code);
  for (const code of codes) expire(archiveTag(code));
  return codes;
}
