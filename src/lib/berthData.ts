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

/** The berths every page reads: worked out once, kept until the refresh job sees them change (or a day goes by). */
export async function keptBerths(league: LeagueConfig, data: LeagueData): Promise<BerthHolder[]> {
  const load = async () => (await currentBerths(league, data))?.holders ?? [];
  try {
    // Keyed by its parts alone (keyedByParts): the refresh job's route and the pages read the same entry.
    return await unstable_cache(keyedByParts(load), ["berths", league.code, String(seasonOf(data))], { tags: [berthTag(league.code)], revalidate: 86_400 })();
  } catch (error) {
    if (noDataCache(error)) return load();
    throw error;
  }
}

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
