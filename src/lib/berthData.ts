import "./asyncLocalStorageShim.ts";
import { berthConfig } from "../config/berths.ts";
import { CUPS } from "../config/cups.ts";
import { getLeagueByCode, LEAGUES, type LeagueConfig } from "../config/leagues.ts";
import { unstable_cache } from "next/cache.js";
import { berthHolders, type BerthHolder, type BerthSources } from "./berthHolders.ts";
import { cacheOnly, isCacheOnly, isNotCached } from "./cacheOnly.ts";
import { cacheScope, keyedByParts } from "./dataCacheKey.ts";
import { getCupDraw } from "./cupData.ts";
import { perfLog, type PerfEntry } from "./perfLog.ts";
import { untracked } from "./untrackedRead.ts";
import { seasonSettled } from "./indexPolicy.ts";
import { getLeagueData, noDataCache, type LeagueData } from "./leagueData.ts";
import { countRead, memoPerRequest } from "./requestScope.ts";

/*
 * A league's continental berths for its season (issue #195), read from the cup's and the Libertadores' data as the
 * site already has it: cache-only (src/lib/cacheOnly.ts), so a Brasileirão page never calls ESPN or loads another
 * competition's season for this. Whatever isn't cached is simply not known yet (the config's override stands in):
 * the cup's and the Libertadores' own pages and the refresh job keep their data cached.
 *
 * Worked out once and kept in the data cache (tag berthTag), so every page of the league reads the same berths in
 * every language (#197's review: /en/brasileirao, rendered before the cup's data was cached, had none while /pt and
 * /es had them). The refresh job (src/lib/refreshRun.ts, refreshBerths) works them out again from the cached data
 * every run and expires that tag, and with it the pages that read it, only when the holders changed.
 */

/** The tag of a league's kept berths (and of the pages that read them). */
export const berthTag = (code: string) => `berths:${code}`;

const buildPhase = () => process.env.NEXT_PHASE === "phase-production-build";

/**
 * A read for the berths: cache-only while the site runs (src/lib/cacheOnly.ts: a page render never calls ESPN for it),
 * but free at the build (#210). The build already downloads every league's and cup's data, and it's where the pages'
 * berths come from until their next regeneration; a cache-only read there made the first locale to prerender, before
 * the cup's data was cached, ship without them while the others had them.
 *
 * Untracked (#219): the cup's draw is kept an hour, or a day with the job (cupData.ts: its own page follows it) and the Libertadores' league
 * data carries the Libertadores' tag. A page is given the shortest `revalidate` and every tag of the entries it reads
 * (src/lib/untrackedRead.ts), so reading them here cut every Brasileirão page (league, club, chances, matches) to an
 * hour (it was STALE at 4,341 s with a 24 h export) and rebuilt it whenever either competition's tag expired, berths
 * unchanged. What the pages follow instead is the kept berths (berthTag, a day): the refresh job works them out again
 * from the cached cups and expires that tag only when the holders change.
 */
export const readFor = <T,>(build: boolean, read: () => Promise<T>, fill = false): Promise<T> => untracked(() => (build || fill ? read() : cacheOnly(read)));

/** The Libertadores' data as the berths read it. */
export const continentalSource = (lib: LeagueConfig, data: LeagueData): NonNullable<BerthSources["continental"]> => ({
  season: data.season,
  teams: data.teams,
  postseason: data.postseason ?? [],
  settled: seasonSettled(lib, data),
});

/**
 * What the cached data says (anything not cached, or failing, is left out: `complete` false). `preloaded`: a source the
 * caller has just read itself (the cup's or the Libertadores' own page, #210), which isn't in the data cache yet
 * within the same render. `fill` (#216): a source that isn't cached is read, and so cached, instead of left out; only
 * the one-time work that keeps the day-long copy asks for it (keptBerths), never a card or the refresh job.
 */
async function sources(cupCode: string | undefined, preloaded: BerthSources = {}, build = buildPhase(), fill = false): Promise<BerthSources & { complete: boolean }> {
  let complete = true;
  const quiet = (what: string) => (error: unknown) => {
    complete = false;
    if (!isNotCached(error)) console.warn(`berths: ${what} unavailable:`, error);
    // Which read was cold, and what refused it (NotCached names the work: "ESPN", "season from source"…), for the runtime logs.
    else perfLog(coldEntry(what, error.message, cacheScope()));
    return undefined;
  };
  const cup = cupCode ? CUPS.find((c) => c.code === cupCode) : undefined;
  const lib = getLeagueByCode("LIB");
  const [cupData, continental] = await Promise.all([
    preloaded.cup ?? (cup ? readFor(build, () => getCupDraw(cup), fill).catch(quiet(cup.code)) : undefined),
    preloaded.continental ?? (lib ? readFor(build, () => getLeagueData(lib), fill).then((data) => continentalSource(lib, data)).catch(quiet("LIB")) : undefined),
  ]);
  return {
    complete,
    ...(cupData ? { cup: { season: cupData.season, teams: cupData.teams, real: cupData.real } } : {}),
    ...(continental ? { continental } : {}),
  };
}

/** The [perf] entry of a cold read (#210): the competition, what refused it and the cache scope it was looked up in. */
export const coldEntry = (what: string, reason: string, scope: string): PerfEntry => ({
  op: "berths-cold",
  key: what,
  ms: 0,
  cache: "miss",
  reason: reason.replace(/^not in the data cache \(cache-only read\): /, ""),
  scope,
});

const seasonOf = (data: LeagueData) => data.seasonYear ?? Number.parseInt(data.season, 10);

/**
 * The season's berth holders as the cached data says now (`complete` false when the cup's or the Libertadores'
 * data wasn't there to read). Undefined for a league whose places don't move with berths.
 */
export async function currentBerths(league: LeagueConfig, data: LeagueData, preloaded: BerthSources = {}, fill = false): Promise<{ holders: BerthHolder[]; complete: boolean } | undefined> {
  const config = berthConfig(league.code);
  const year = seasonOf(data);
  if (!config || !Number.isFinite(year)) return undefined;
  const { complete, ...found } = await sources(config.cup?.code, preloaded, buildPhase(), fill);
  return { holders: berthHolders(config, year, data.teams, found), complete };
}

/** How long a copy made while the cup's or the Libertadores' data wasn't cached is kept (#206): the pages that read it render again after this, never on every visit. */
export const PENDING_BERTHS_SECONDS = 600;
/** How long a complete copy is kept (the refresh job expires it sooner when the holders change). */
export const KEPT_BERTHS_SECONDS = 86_400;

/** Keeps `holders` in the data cache under `key` for `seconds` (the first one kept is read back until it expires). */
export type KeepBerths = (key: readonly string[], seconds: number, holders: BerthHolder[], tag: string) => Promise<BerthHolder[]>;

const keepInDataCache: KeepBerths = async (key, seconds, holders, tag) => {
  const load = async () => holders;
  try {
    // Keyed by its parts alone (keyedByParts): the refresh job's route and the pages read the same entry.
    countRead("berths");
    return await unstable_cache(keyedByParts(load), [...key], { tags: [tag], revalidate: seconds })();
  } catch (error) {
    if (noDataCache(error)) return load();
    throw error;
  }
};

/** Reads the copy kept under `key` without keeping anything: undefined when there is none (#208). */
export type PeekBerths = (key: readonly string[], seconds: number, tag: string) => Promise<BerthHolder[] | undefined>;

class NoKeptCopy extends Error {}

/**
 * A read-only look at a kept copy: the same entry as keepInDataCache (the key from its parts alone, the same time and
 * tag), but its loader throws, so a miss stores nothing (unstable_cache keeps only what its loader returns), and a stale
 * copy is still returned (Next gives back the stale value when the foreground revalidation fails).
 */
const peekInDataCache: PeekBerths = async (key, seconds, tag) => {
  const load = async (): Promise<BerthHolder[]> => {
    throw new NoKeptCopy();
  };
  try {
    countRead("berths");
    return await unstable_cache(keyedByParts(load), [...key], { tags: [tag], revalidate: seconds })();
  } catch (error) {
    if (error instanceof NoKeptCopy || noDataCache(error)) return undefined;
    throw error;
  }
};

/** The complete copy's key. "-v2": the copies kept before #206 may hold none, made while the cup's data was cold. */
const keptKey = (league: LeagueConfig, data: LeagueData) => ["berths-v2", league.code, String(seasonOf(data))];

/**
 * The berths every page reads (#203, #206, #216). Worked out from the cup and Libertadores data and kept a day
 * (KEPT_BERTHS_SECONDS, or until the refresh job sees the holders change); every page in every language reads that same
 * copy. An answer made while that data couldn't be had (`complete` false) is never kept that long: it's kept
 * PENDING_BERTHS_SECONDS under its own key, so the pages that read it (their ISR follows the shortest entry they read)
 * render again after ten minutes and try again; then the complete copy takes over and they're kept a day again.
 *
 * How the one complete copy comes about, in order (each region's data cache holds its own: a page's regeneration can't
 * count on a render in another region, or of another language, having kept it):
 * 1. The cached cup and Libertadores data (cache-only, no ESPN) say everything: kept a day (#206).
 * 2. Not everything is cached, but a complete copy is already kept: it's returned, read only, nothing written (#208:
 *    the page then reads only the day-long entry, agrees with the other languages' and isn't rendered again every ten
 *    minutes).
 * 3. Neither (#216: a regeneration in a region where nothing was cached, or only the Libertadores' data): the missing
 *    competition is read now, once, which also caches it for its own pages, and the complete answer is kept a day for
 *    every language. That's one cup draw (a few ESPN calls), and the Libertadores' season only when it's cold too, per
 *    region per day at most: a regeneration, never a visit, and the page's ISR is untouched. Not inside a cache-only
 *    read (a share card never calls ESPN: it gets steps 1 and 2 alone).
 * 4. Still incomplete (the feed failing): the partial answer is kept ten minutes under the pending key, as before.
 */
export async function keptBerths(
  league: LeagueConfig,
  data: LeagueData,
  { current = currentBerths, keep = keepInDataCache, peek = peekInDataCache, fill = !isCacheOnly() }: { current?: typeof currentBerths; keep?: KeepBerths; peek?: PeekBerths; fill?: boolean } = {},
): Promise<BerthHolder[]> {
  let found = await current(league, data);
  if (!found) return [];
  const tag = berthTag(league.code);
  if (found.complete) return keep(keptKey(league, data), KEPT_BERTHS_SECONDS, found.holders, tag);
  const complete = await peek(keptKey(league, data), KEPT_BERTHS_SECONDS, tag);
  if (complete) return complete;
  if (fill) {
    const filled = await current(league, data, {}, true);
    if (filled) found = filled;
    if (found.complete) return keep(keptKey(league, data), KEPT_BERTHS_SECONDS, found.holders, tag);
  }
  return keep(["berths-pending", league.code, String(seasonOf(data))], PENDING_BERTHS_SECONDS, found.holders, tag);
}

/** The complete copy the pages read, as kept (`holders`, when none is kept yet: then kept as the copy). For the refresh job. */
export const storedBerths = (league: LeagueConfig, data: LeagueData, holders: BerthHolder[], keep: KeepBerths = keepInDataCache) =>
  keep(keptKey(league, data), KEPT_BERTHS_SECONDS, holders, berthTag(league.code));

/** The same holders, whatever their order (what the refresh job compares). */
export const berthsKey = (holders: readonly BerthHolder[]) => holders.map((h) => `${h.teamId}:${h.reason}`).sort().join(",");

/** One answer per key object: the primitive-keyed per-request memo (requestScope) is what a render uses now (#222). */
export const onceFor = <T,>(map: WeakMap<object, Promise<T>>, key: object, make: () => Promise<T>): Promise<T> => {
  const known = map.get(key);
  if (known) return known;
  const made = make();
  map.set(key, made);
  return made;
};

/** The league's data with its season's berth holders (`berths`), when its places move with them; else as it is. */
export async function withBerths(league: LeagueConfig, data: LeagueData): Promise<LeagueData> {
  if (!berthConfig(league.code) || data.berths || !Number.isFinite(seasonOf(data))) return data;
  // Once per request, by the league and its season (#222), not by the data object: the page and its metadata read
  // the same entries once.
  const holders = await memoPerRequest(`berths:${league.code}:${seasonOf(data)}`, () => keptBerths(league, data));
  return holders.length ? { ...data, berths: holders } : data;
}

/**
 * Keeps the complete berths from a render that has just read the cup's or the Libertadores' data itself (their own
 * page: the one place that data is read at runtime, #210). On a prebuilt deployment (uat) what the build's prerenders
 * kept isn't in the runtime data cache, and the Brasileirão's regeneration can only read what's cached: so the
 * competition's own page leaves the complete copy (berths-v2, the entry the Brasileirão's pages peek at) there once
 * it has both competitions' data. Nothing incomplete is kept, nothing is fetched (the other competition's data is a
 * cache-only read) and a copy already kept is left alone (the refresh job expires it when the holders change).
 * Returns the leagues whose complete copy was written or already there.
 */
export async function warmBerths(
  kind: "cup" | "continental",
  code: string,
  preloaded: BerthSources,
  {
    leagueData = (league) => cacheOnly(() => getLeagueData(league)).catch(() => undefined),
    current = currentBerths,
    keep = keepInDataCache,
  }: { leagueData?: (league: LeagueConfig) => Promise<LeagueData | undefined>; current?: typeof currentBerths; keep?: KeepBerths } = {},
): Promise<string[]> {
  // Untracked (#219): the competition's own page isn't tagged with the Brasileirão's data or berths, so it isn't
  // rebuilt (and rewritten) whenever the Brasileirão's results change.
  return untracked(async () => {
    const warmed: string[] = [];
    for (const league of LEAGUES) {
      const config = berthConfig(league.code);
      if (!config || (kind === "cup" ? config.cup?.code !== code : code !== "LIB")) continue;
      const data = await leagueData(league);
      if (!data) continue;
      const found = await current(league, data, preloaded);
      if (!found?.complete) continue;
      await keep(keptKey(league, data), KEPT_BERTHS_SECONDS, found.holders, berthTag(league.code));
      warmed.push(league.code);
    }
    return warmed;
  });
}

/** The competitions a league's berths come from, by name, for the note under its table ("Copa do Brasil"). */
export function berthNames(league: LeagueConfig): { cup?: string; continental: string } {
  const code = berthConfig(league.code)?.cup?.code;
  const cup = code ? CUPS.find((c) => c.code === code)?.name : undefined;
  return { ...(cup ? { cup } : {}), continental: getLeagueByCode("LIB")?.name ?? "Copa Libertadores" };
}
