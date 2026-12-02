import { berthConfig } from "../config/berths.ts";
import { CUPS } from "../config/cups.ts";
import { getLeagueByCode, type LeagueConfig } from "../config/leagues.ts";
import { berthHolders, type BerthSources } from "./berthHolders.ts";
import { cacheOnly, isNotCached } from "./cacheOnly.ts";
import { getCupData } from "./cupData.ts";
import { seasonSettled } from "./indexPolicy.ts";
import { getLeagueData, type LeagueData } from "./leagueData.ts";

/*
 * A league's continental berths for its season (issue #195), read from the cup's and the Libertadores' data as the
 * site already has it: cache-only (src/lib/cacheOnly.ts), so a Brasileirão page never calls ESPN or loads another
 * competition's season for this. Whatever isn't cached is simply not known yet (the config's override stands in):
 * the cup's and the Libertadores' own pages and the refresh job keep their data cached.
 */

/** What the cached data says (anything not cached, or failing, is left out). */
async function sources(cupCode: string | undefined): Promise<BerthSources> {
  const quiet = (what: string) => (error: unknown) => {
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
    ...(cupData ? { cup: { season: cupData.season, teams: cupData.teams, real: cupData.real } } : {}),
    ...(libData && lib ? { continental: { season: libData.season, teams: libData.teams, postseason: libData.postseason ?? [], settled: seasonSettled(lib, libData) } } : {}),
  };
}

/** The league's data with its season's berth holders (`berths`), when its places move with them; else as it is. */
export async function withBerths(league: LeagueConfig, data: LeagueData): Promise<LeagueData> {
  const config = berthConfig(league.code);
  if (!config || data.berths) return data;
  const year = data.seasonYear ?? Number.parseInt(data.season, 10);
  if (!Number.isFinite(year)) return data;
  const holders = berthHolders(config, year, data.teams, await sources(config.cup?.code));
  return holders.length ? { ...data, berths: holders } : data;
}

/** The competitions a league's berths come from, by name, for the note under its table ("Copa do Brasil"). */
export function berthNames(league: LeagueConfig): { cup?: string; continental: string } {
  const code = berthConfig(league.code)?.cup?.code;
  const cup = code ? CUPS.find((c) => c.code === code)?.name : undefined;
  return { ...(cup ? { cup } : {}), continental: getLeagueByCode("LIB")?.name ?? "Copa Libertadores" };
}
