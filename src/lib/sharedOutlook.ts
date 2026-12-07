// The file itself (".js"): these modules also run outside Next (scripts, tests), whose Node needs the extension.
import { unstable_cache } from "next/cache.js";
import type { LeagueConfig } from "../config/leagues.ts";
import { withBerths } from "./berthData.ts";
import { runMonteCarlo, type MonteCarloResult } from "../engine/montecarlo.ts";
import { dataVersion, outlookFromRun, outlookSetup, peekLeagueOutlook, primeLeagueOutlook, type LeagueOutlook, type OutlookSetup } from "./clubOutlook.ts";
import type { LeagueData } from "./leagueData.ts";
import { SCENARIO_ITERATIONS, SCENARIO_SEED } from "./scenario.ts";
import { SIM_VERSION } from "./simVersion.ts";
import { safetyNetSeconds } from "./costChoices.ts";
import { perfLog, since } from "./perfLog.ts";
import { refuseWork } from "./cacheOnly.ts";
import { keyedByParts } from "./dataCacheKey.ts";
import { countRead, memoPerRequest } from "./requestScope.ts";

/*
 * One season outlook per league, data version and model, shared by every page
 * that shows it (the league page's projected table, every club page and its
 * images, the match pages' clubs): the Monte Carlo runs once per new set of
 * results and is kept in Next's data cache, which every server instance reads
 * and which outlives a deployment. So two club pages built from the same
 * results show chances from the same simulated seasons, wherever and whenever
 * they're rendered (their chances add up: one champion, two promoted…), and a
 * cold server reads the run instead of working it out again.
 *
 * Every page that reads it is tagged outlookTag (by a marker entry, see
 * markPage), so revalidating that tag with the league's data tag
 * (src/app/api/revalidate/leagues) refreshes the league page and every club
 * page of a league together, from the same new data.
 */

/** The tag of every page that shows a league's outlook: revalidate it (with dataTag) to refresh them all together. */
export const outlookTag = (code: string) => `league:${code}-outlook`;

/** The tag of a league's ESPN data (src/lib/leagueData.ts), and of the pages that fetched it. */
export const dataTag = (code: string) => `league:${code}`;

/** The tag of a league's stored runs (one per data version; revalidating it makes them run again). */
export const runTag = (code: string) => `league:${code}-runs`;

/**
 * What a stored run holds besides the table: "table", or "playoff" when the
 * season outlook plays the league's play-off too (its winners' counts). A run
 * stored before the outlook played it must not stand in for one that does.
 */
export type RunShape = "table" | "playoff";

/** The data cache key of a league's run: league, data version, SIM_VERSION and what the run holds. */
export const outlookKey = (code: string, version: string, shape: RunShape = "table") => ["league-outlook", code, version, `sim-${SIM_VERSION}`, ...(shape === "table" ? [] : [shape])];

/** Outside a Next.js server or build (scripts, tests) there is no data cache: the run is worked out on the spot. */
const noDataCache = (error: unknown) => error instanceof Error && error.message.includes("incrementalCache missing");

/** A data cache read, or the value worked out on the spot without a data cache. */
async function fromDataCache<T>(work: () => Promise<T>, key: string[], tags: string[], revalidate: number | false = false): Promise<T> {
  try {
    countRead(String(key[0]));
    return await unstable_cache(keyedByParts(work), key, { tags, revalidate })();
  } catch (error) {
    if (noDataCache(error)) return work();
    throw error;
  }
}

/**
 * Tags the page being rendered with outlookTag: a tiny entry read on every
 * render (a page is tagged with the entries it reads, and only then: a render
 * that reused another's data or run in flight would otherwise miss the tags).
 * Also the page's safety net (safetyNetSeconds: six hours, 24 with choice A):
 * a page follows the shortest-lived entry it reads, and its own `revalidate`
 * export is the longer one, so every page that shows an outlook (a league's,
 * its clubs', chances' and matches', the home page) is rebuilt within it even
 * when its league's data isn't in the data cache (a first-party league).
 */
const markPage = (code: string) => memoPerRequest(`league-pages:${code}`, () => fromDataCache(async () => code, ["league-pages", code], [outlookTag(code)], safetyNetSeconds()));

/**
 * The safety net (safetyNetSeconds) for a page that shows no outlook (a cup's,
 * a continental competition's): a tiny entry read on every render, as
 * markPage's, without its tag. Such a page's own data is kept as long or
 * shorter, but a render that shares another's load in flight (the three
 * languages during a build) reads none of it.
 */
export const pageClock = (code: string) => memoPerRequest(`page-clock:${code}`, () => fromDataCache(async () => code, ["page-clock", code], [], safetyNetSeconds()));

/** Runs being worked out on this server, so renders at the same moment share one (each still reads the cache). */
const pending = new Map<string, Promise<MonteCarloResult>>();

/** The Monte Carlo of a league's setup, from the data cache (or worked out once and stored there). */
function sharedRun(league: LeagueConfig, setup: OutlookSetup, version: string): Promise<MonteCarloResult> {
  const shape: RunShape = setup.input.playoff ? "playoff" : "table";
  const id = `${league.code}:${version}:${shape}`;
  const start = performance.now();
  // For the [perf] line only: did this call run the simulation (miss), wait for one in flight (shared), or neither (hit)?
  let ran: "run" | "shared" | undefined;
  let runMs: number | undefined;
  const work = () => {
    let promise = pending.get(id);
    if (!promise) {
      // A card's cache-only read never starts a season run (src/lib/cacheOnly.ts): it only reads a stored one.
      // Except with sample data (local builds and the e2e tests only): its games are dated from the moment it's
      // generated, so its data version, and the run's key, change on every load and no run is ever found.
      if (process.env.FOOTSIMU_SAMPLE_DATA !== "1") refuseWork("season run");
      ran = "run";
      promise = Promise.resolve().then(() => {
        const t0 = performance.now();
        const result = runMonteCarlo({ ...setup.input, iterations: SCENARIO_ITERATIONS, seed: SCENARIO_SEED });
        runMs = since(t0);
        return result;
      });
      pending.set(id, promise);
      const forget = () => pending.delete(id);
      promise.then(forget, forget);
    } else ran = "shared";
    return promise;
  };
  // The same data and model always give the same run: kept until runTag is revalidated.
  const run = fromDataCache(work, outlookKey(league.code, version, shape), [runTag(league.code)]);
  void run.then(() =>
    perfLog({
      op: "league-outlook",
      key: league.slug,
      ms: since(start),
      cache: ran ? "miss" : "hit",
      version,
      ...(ran === "shared" ? { shared: true } : {}),
      ...(runMs !== undefined ? { runMs, runs: SCENARIO_ITERATIONS } : {}),
    }),
  ).catch(() => {});
  return run;
}

/**
 * The league's outlook for its data, as every page shows it: the shared run
 * (see above), turned into the outlook here, and kept as this server's copy
 * (cachedLeagueOutlook and the match pages' results then read the same).
 * Once per request for the same data, keyed by the league's code and the data's
 * version, not by the data object's identity (#222): the page and its metadata
 * read it as equal but distinct objects, and each made its own marker and run
 * reads. Now they read each entry once.
 */
export function sharedLeagueOutlook(league: LeagueConfig, given: LeagueData): Promise<LeagueOutlook | null> {
  return memoPerRequest(`outlook:${league.code}:${dataVersion(given)}`, () => outlookOf(league, given));
}

async function outlookOf(league: LeagueConfig, given: LeagueData): Promise<LeagueOutlook | null> {
  await markPage(league.code);
  // The season's berths, where they move the places (the Brasileirão's, issue #195): read cache-only, never fetched.
  const data = await withBerths(league, given);
  const setup = outlookSetup(league, data);
  if (!setup) {
    primeLeagueOutlook(league, data, null, null);
    return null;
  }
  // Read on every render (so the page is tagged and reads what every other page reads), turned into an outlook
  // once: renders at the same moment wait for the same run, and the first one back keeps the outlook for the others.
  const run = await sharedRun(league, setup, dataVersion(data));
  const known = peekLeagueOutlook(league, data);
  if (known?.outlook) return known.outlook;
  const outlook = outlookFromRun(league, data, setup, run);
  primeLeagueOutlook(league, data, setup, outlook);
  return outlook;
}
