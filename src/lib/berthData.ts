import { berthConfig } from "../config/berths.ts";
import { CUPS } from "../config/cups.ts";
import { getLeagueByCode, type LeagueConfig } from "../config/leagues.ts";
import { unstable_cache } from "next/cache.js";
import { berthHolders, type BerthHolder, type BerthSources } from "./berthHolders.ts";
import { cacheOnly, isNotCached } from "./cacheOnly.ts";
import { keyedByParts } from "./dataCacheKey.ts";
import { getCupData } from "./cupData.ts";
import { seasonSettled } from "./indexPolicy.ts";
import { getLeagueData, noDataCache, type LeagueData } from "./leagueData.ts";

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

/** What the cached data says (anything not cached, or failing, is left out: `complete` false). */
async function sources(cupCode: string | undefined): Promise<BerthSources & { complete: boolean }> {
  let complete = true;
  const quiet = (what: string) => (error: unknown) => {
    complete = false;
    if (!isNotCached(error)) console.warn(`berths: ${what} unavailable:`, error);
    return undefined;
  };
  const cup = cupCode ? CUPS.find((c) => c.code === cupCode) : undefined;
  const lib = getLeagueByCode("LIB");
  const [cupData, libData] = await Promise.all([
    cup ? cacheOnly(() => getCupData(cup)).catch(quiet(cup.code)) : undefined,
    lib ? cacheOnly(() => getLeagueData(lib)).catch(quiet("LIB")) : undefined,
  ]);
  return {
    complete,
    ...(cupData ? { cup: { season: cupData.season, teams: cupData.teams, real: cupData.real } } : {}),
    ...(libData && lib ? { continental: { season: libData.season, teams: libData.teams, postseason: libData.postseason ?? [], settled: seasonSettled(lib, libData) } } : {}),
  };
}

const seasonOf = (data: LeagueData) => data.seasonYear ?? Number.parseInt(data.season, 10);

/**
 * The season's berth holders as the cached data says now (`complete` false when the cup's or the Libertadores'
 * data wasn't there to read). Undefined for a league whose places don't move with berths.
 */
export async function currentBerths(league: LeagueConfig, data: LeagueData): Promise<{ holders: BerthHolder[]; complete: boolean } | undefined> {
  const config = berthConfig(league.code);
  const year = seasonOf(data);
  if (!config || !Number.isFinite(year)) return undefined;
  const { complete, ...found } = await sources(config.cup?.code);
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
    return await unstable_cache(keyedByParts(load), [...key], { tags: [tag], revalidate: seconds })();
  } catch (error) {
    if (noDataCache(error)) return load();
    throw error;
  }
};

/** The complete copy's key. "-v2": the copies kept before #206 may hold none, made while the cup's data was cold. */
const keptKey = (league: LeagueConfig, data: LeagueData) => ["berths-v2", league.code, String(seasonOf(data))];

/**
 * The berths every page reads (#203, #206). Worked out from the cached cup and Libertadores data (cache-only, no
 * ESPN); a complete answer is kept a day (KEPT_BERTHS_SECONDS, or until the refresh job sees the holders change), and
 * every page in every language reads that same copy. An answer made while that data wasn't cached (`complete` false,
 * at a build's prerender for one) is never kept that long: it's kept PENDING_BERTHS_SECONDS under its own key, so the
 * pages that read it (their ISR follows the shortest entry they read) render again after ten minutes and try again,
 * until the data is there; then the complete copy takes over and they're kept a day again.
 */
export async function keptBerths(
  league: LeagueConfig,
  data: LeagueData,
  { current = currentBerths, keep = keepInDataCache }: { current?: typeof currentBerths; keep?: KeepBerths } = {},
): Promise<BerthHolder[]> {
  const found = await current(league, data);
  if (!found) return [];
  if (found.complete) return keep(keptKey(league, data), KEPT_BERTHS_SECONDS, found.holders, berthTag(league.code));
  return keep(["berths-pending", league.code, String(seasonOf(data))], PENDING_BERTHS_SECONDS, found.holders, berthTag(league.code));
}

/** The complete copy the pages read, as kept (`holders`, when none is kept yet: then kept as the copy). For the refresh job. */
export const storedBerths = (league: LeagueConfig, data: LeagueData, holders: BerthHolder[], keep: KeepBerths = keepInDataCache) =>
  keep(keptKey(league, data), KEPT_BERTHS_SECONDS, holders, berthTag(league.code));

/** The same holders, whatever their order (what the refresh job compares). */
export const berthsKey = (holders: readonly BerthHolder[]) => holders.map((h) => `${h.teamId}:${h.reason}`).sort().join(",");

/** The league's data with its season's berth holders (`berths`), when its places move with them; else as it is. */
export async function withBerths(league: LeagueConfig, data: LeagueData): Promise<LeagueData> {
  if (!berthConfig(league.code) || data.berths || !Number.isFinite(seasonOf(data))) return data;
  const holders = await keptBerths(league, data);
  return holders.length ? { ...data, berths: holders } : data;
}

/** The competitions a league's berths come from, by name, for the note under its table ("Copa do Brasil"). */
export function berthNames(league: LeagueConfig): { cup?: string; continental: string } {
  const code = berthConfig(league.code)?.cup?.code;
  const cup = code ? CUPS.find((c) => c.code === code)?.name : undefined;
  return { ...(cup ? { cup } : {}), continental: getLeagueByCode("LIB")?.name ?? "Copa Libertadores" };
}
