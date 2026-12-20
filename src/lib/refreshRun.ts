import { berthConfig } from "../config/berths.ts";
import { CUPS, type CupConfig } from "../config/cups.ts";
import { getLeagueByCode, LEAGUES, type LeagueConfig } from "../config/leagues.ts";
import { berthsKey, berthTag, currentBerths, storedBerths } from "./berthData.ts";
import type { BerthHolder, BerthSources } from "./berthHolders.ts";
import { archiveTag } from "./archiveTag.ts";
import { hasClubPages } from "./clubs.ts";
import { cacheOnly } from "./cacheOnly.ts";
import { currentSeasonYear as cupYear, cachedCupDraw, cupSeasonLabel, freshCupDraw, keepCupDraw, type CupDraw } from "./cupData.ts";
import { cupChange, cupPlan, cupSource, cupTag, type CupCheckWhy } from "./cupRefresh.ts";
import { ESPN_TIMEOUT_MS, fetchEspnDays, type EspnEvent } from "./espn.ts";
import { useStoredSeason } from "./seasonStore.ts";
import { currentSeasonYear, freshLeagueData, getLeagueBase, type LeagueData } from "./leagueData.ts";
import { activeSpan, continentalPlan, refreshPlan, refreshReason, scoreboardVerdict, type CheckWhy, type RefreshReason } from "./leagueRefresh.ts";
import { readsSoFar, withRequestScope } from "./requestScope.ts";
import { parseStoredCup } from "./storedCup.ts";
import { isCup, isStoredKey, unpackSeason } from "./seasonFiles.ts";
import { parseStoredSeason } from "./storedSeason.ts";
import { fetchSeasonBundle, sha256, parsePublications, publicationState, publishedSource, publishedTag, type PublicationState, type PublishedSource } from "./publishedData.ts";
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
  /**
   * A cup's draw read as its page reads it, kept when it isn't (keepCupDraw, #285). Without it (the tests), the draw is
   * read cache-only (cupCached) and a draw that isn't kept is left for a page to load, as before #285.
   */
  cupKept?: (cup: CupConfig) => Promise<{ draw?: CupDraw; filled: boolean }>;
  /** A continental competition's kept data, read as its page reads it, kept when it isn't (keepContinental, #285). */
  continentalKept?: (league: LeagueConfig) => Promise<{ data?: LeagueData; filled: boolean }>;
  /** The continental competitions to look at (every one by default). */
  continental?: readonly LeagueConfig[];
}

/** What the route passes so that the run keeps what isn't kept (#285); the tests leave them out. */
export const runtimeKeepers: Pick<RefreshDeps, "cupKept" | "continentalKept"> = {
  cupKept: keepCupDraw,
  continentalKept: (league) => keepContinental(league),
};

/**
 * A continental competition's kept data as the refresh job reads it (#285): as its own page reads it (getLeagueBase),
 * so it's kept (one download of its season) when it isn't, refreshed in the background when past its keep time, and
 * returned as it is otherwise, nothing fetched. `filled`: this read downloaded and kept it. Undefined when ESPN can't
 * be read.
 */
export const keepContinental = (league: LeagueConfig): Promise<{ data?: LeagueData; filled: boolean }> =>
  withRequestScope(async () => {
    const data = await getLeagueBase(league).catch((error: unknown) => {
      console.warn(`${league.code}: no data to keep:`, error);
      return undefined;
    });
    return { ...(data ? { data } : {}), filled: readsSoFar().writes > 0 };
  });

export interface CupRefreshResult {
  cup: string;
  /** "filled": not kept, so downloaded and kept by this run (#285); nothing to compare it with. */
  reason: RefreshReason | "filled";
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
    // Publications invalidate the stored season. Even a forced check must
    // not download a scoreboard or compare it to editorial corrections.
    if (useStoredSeason(league.code, currentSeasonYear(league, new Date(now)))) {
      results.push({ league: league.code, reason: "unchanged", why: "own-data" });
      return;
    }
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
  // The continental competitions, then the cups, after the leagues (a league's berths are worked out from the
  // Libertadores' kept data and the draws the cups' check has just found).
  const scope = { ...(only ? { only } : {}), ...(full ? { full } : {}) };
  const continental = await refreshContinental(scope, deps, now);
  const cups = await refreshCups(scope, deps, now);
  const berths = await refreshBerths(leagues, cachedOf, deps, cups.draws);
  return { checked: results.length, fetched, scoreboards, refreshed, berths, results, continental, cups: cups.summary };
}

export interface ContinentalRefreshResult {
  league: string;
  /** "filled": not kept, so downloaded and kept by this run; nothing to compare it with. */
  reason: RefreshReason | "filled";
  why: CheckWhy;
  via?: "scoreboard" | "season";
}

/**
 * Every continental competition's check (#285; `only`: one's code, and none when it names another competition): its
 * kept data read as its own page reads it (continentalKept: kept when it isn't, one download of its season, refreshed
 * when past its keep time), so the club pages, which read it cache-only (clubOtherGames), find it after every
 * deployment without missing first and coming back every hour. Then, while one of its games is near, under way or
 * just over (continentalPlan), compared with ESPN through the small feed first and its season downloaded only when
 * that differs; when a result or a fixture changed, its data and outlook tags are expired at once, as a domestic
 * league's are, and the next run keeps the new data. Without continentalKept (the tests), read cache-only (cached)
 * and nothing is kept.
 */
async function refreshContinental({ only, full }: { only?: string; full?: boolean }, deps: RefreshDeps, now: number) {
  const keptOf =
    deps.continentalKept ??
    (async (league: LeagueConfig) => {
      const data = await (deps.cached ?? ((l: LeagueConfig) => cacheOnly(() => getLeagueBase(l)).catch(() => undefined)))(league);
      return { ...(data ? { data } : {}), filled: false };
    });
  const freshOf = deps.fresh ?? ((league: LeagueConfig) => freshLeagueData(league, { xg: false }));
  const scoreboard = deps.scoreboard ?? ((slug: string, from: number, to: number) => fetchEspnDays(slug, from, to, { cache: "no-store", timeoutMs: ESPN_TIMEOUT_MS, perf: true }));
  const competitions = (deps.continental ?? CONTINENTAL).filter((l) => !only || l.code === only);
  const results: ContinentalRefreshResult[] = [];
  const check = async (league: LeagueConfig) => {
    if (useStoredSeason(league.code, currentSeasonYear(league, new Date(now)))) {
      // Warm the shared publication for cache-only club pages without polling a scoreboard.
      const kept = await deps.continentalKept?.(league);
      results.push({ league: league.code, reason: kept?.filled ? "filled" : "unchanged", why: "own-data" });
      return;
    }
    const { data: cached, filled } = await keptOf(league);
    if (filled) {
      results.push({ league: league.code, reason: "filled", why: "cold", via: "season" });
      return;
    }
    if (!cached) {
      results.push({ league: league.code, reason: "unavailable", why: "cold" });
      return;
    }
    const plan = continentalPlan(cached, now, Boolean(full) || Boolean(only));
    if (!plan.check) {
      results.push({ league: league.code, reason: "skipped", why: plan.why });
      return;
    }
    if (plan.scoreboardFirst && league.espn) {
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
    const reason = refreshReason(cached, await freshOf(league));
    if (reason === "changed") {
      deps.expire(dataTag(league.code));
      deps.expire(outlookTag(league.code));
    }
    results.push({ league: league.code, reason, why: plan.why, via: "season" });
  };
  for (let i = 0; i < competitions.length; i += AT_ONCE) await Promise.all(competitions.slice(i, i + AT_ONCE).map(check));
  return {
    checked: results.length,
    filled: results.filter((r) => r.reason === "filled").map((r) => r.league),
    fetched: results.filter((r) => r.via === "season").length,
    scoreboards: results.filter((r) => r.via === "scoreboard").length,
    refreshed: results.filter((r) => r.reason === "changed").map((r) => r.league),
    results,
  };
}

/** The continental competitions the club pages read (otherCompetitions): every one with an ESPN feed. */
const CONTINENTAL = LEAGUES.filter((l) => l.continental && l.espn && !l.firstParty);

/**
 * Every cup's check (`only`: one cup's code, and no cup at all when it names a league): a cup with a game near, under
 * way or just over is compared with ESPN (cupPlan), through the small feed first and its draw downloaded only when
 * that differs; when the draw or a result changed, its `cup:{code}` tag is expired at once, so every page and entry
 * that reads the cup (its own pages, My World's start for it, /api/next-round, the berths read from it) is built
 * again from the new draw on its next visit. The draw is read as the cup's page reads it (cupKept, #285): a draw that
 * isn't kept is downloaded and kept ("filled", nothing to compare), so the club pages and the berths, which read it
 * cache-only, find it after a deployment without waiting a day for the cup's page; without cupKept (the tests) it's
 * read cache-only and one that isn't kept is skipped. Returns the summary for the route's answer and the fresh draws
 * of the cups that changed (for the berths, whose cache entry is now expired and so can't be read until a page or the
 * next run loads it).
 */
async function refreshCups({ only, full }: { only?: string; full?: boolean }, deps: RefreshDeps, now: number) {
  const keptOf =
    deps.cupKept ??
    (async (cup: CupConfig) => {
      const draw = await (deps.cupCached ?? cachedCupDraw)(cup);
      return { ...(draw ? { draw } : {}), filled: false };
    });
  const freshOf = deps.cupFresh ?? freshCupDraw;
  const scoreboard = deps.scoreboard ?? ((slug: string, from: number, to: number) => fetchEspnDays(slug, from, to, { cache: "no-store", timeoutMs: ESPN_TIMEOUT_MS, perf: true }));
  const cups = (deps.cups ?? CUPS).filter((c) => !only || c.code === only);
  const results: CupRefreshResult[] = [];
  const draws = new Map<string, CupDraw>();
  const check = async (cup: CupConfig) => {
    if (useStoredSeason(cup.code, cupYear(cup, new Date(now)))) {
      // Warm the shared publication for cache-only club pages without polling a scoreboard.
      const kept = await deps.cupKept?.(cup);
      results.push({ cup: cup.code, reason: kept?.filled ? "filled" : "unchanged", why: "own-data" });
      return;
    }
    const { draw: cached, filled } = await keptOf(cup);
    if (filled) {
      results.push({ cup: cup.code, reason: "filled", why: "cold", via: "season" });
      return;
    }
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
    filled: results.filter((r) => r.reason === "filled").map((r) => r.cup),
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

/** Authenticated by the existing route. Never expire pages until the exact
 * publication is visible through the same GitHub URL the pages will read. */
export async function announceSeason(param: string, deps: {
  expire: Expire; fetcher?: typeof fetch; env?: Record<string, string | undefined>;
}) {
  const match = /^season:([A-Z0-9]{2,6}):(\d{4}):([a-f0-9]{64}):(update|correction)$/.exec(param);
  if (!match) return { state: "invalid" };
  const [, code, start, digest, scope] = match;
  const year = Number(start);
  const league = getLeagueByCode(code!) ?? CUPS.find(c => c.code === code);
  const env = deps.env ?? process.env;
  if (!league || !isStoredKey(code + ":" + start)) return { state: "invalid" };
  if (env.FOOTSIMU_SEASON_URL?.trim() !== "data" || !useStoredSeason(league.code, year, env)) return { state: "disabled" };
  try {
    const text = await fetchSeasonBundle(league.code, year, deps.fetcher);
    if (sha256(text) !== digest) return { state: "pending" };
    const pair = unpackSeason(text);
    if (isCup(league)) parseStoredCup(league, year, pair.season, pair.overrides);
    else parseStoredSeason(league, year, pair.season, pair.overrides);
  } catch (error) {
    console.warn(league.code + ": season verification failed", error);
    return { state: "unavailable" };
  }
  if (isCup(league)) deps.expire(cupTag(league));
  else {
    deps.expire(dataTag(league.code));
    deps.expire(outlookTag(league.code));
    if (scope === "correction") {
      deps.expire(archiveTag(league.code));
      deps.expire(matchSettledTag(league.code));
    }
  }
  return { state: "published", code, year, digest };
}
