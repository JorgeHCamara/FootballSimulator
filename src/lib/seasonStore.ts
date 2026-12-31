import archives from "../data/registry/archives.json" with { type: "json" };
import type { LeagueData } from "./leagueData.ts";
import { readFile } from "node:fs/promises";
import { cupLayouts, isCup, storedKeys, type Competition, SEASON_BRANCH_URL, unpackSeason, isStoredKey, selectedSeasons } from "./seasonFiles.ts";
import { unstable_cache } from "next/cache.js";
import type { CupConfig } from "../config/cups.ts";
import type { CupDraw } from "./cupData.ts";
import { parseStoredCup } from "./storedCup.ts";
import type { LeagueConfig } from "../config/leagues.ts";
import { cacheScope, configFingerprint, keyedByParts } from "./dataCacheKey.ts";
import { DEFAULT_DATA_URL, fetchSeasonArchive, sha256, fetchSeasonBundle, fetchSeasonFiles, publishedKeepSeconds, publishedSource } from "./publishedData.ts";
import { countRead, memoPerRequest } from "./requestScope.ts";
import { parseStoredSeason, type StoredSeason } from "./storedSeason.ts";

// Explicit roots (including offline checkouts) take precedence over hosting defaults.
function seasonRoot(env: Record<string, string | undefined>) {
  const hosted = env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview";
  return env.FOOTSIMU_SEASON_URL?.trim() || (hosted && !env.FOOTSIMU_DATA_URL?.trim() ? "data" : undefined);
}

export function usesSeasonBranch(code: string, year: number, env: Record<string, string | undefined> = process.env) {
  return seasonRoot(env) === "data" && useStoredSeason(code, year, env);
}

// The local review path reads the checkout. Published deployments use the
// remote source and should not carry backup seasons in every function.
export async function localFiles(code: string, year: number) {
  const root = process.cwd() + "/src/data/";
  const [season, overrides] = await Promise.all([
    readFile(/* turbopackIgnore: true */ root + "seasons/" + code + "/" + year + ".json", "utf8"),
    readFile(/* turbopackIgnore: true */ root + "overrides/" + code + ".json", "utf8"),
  ]);
  return { season: JSON.parse(season) as unknown, overrides: JSON.parse(overrides) as unknown };
}

/** The selection controls which publications come from the data branch.
 * Unselected competitions still use the reviewed repository, never a sports API. */
export function useStoredSeason(code: string, year: number, env: Record<string, string | undefined> = process.env) {
  const key = code + ":" + year;
  return env.FOOTSIMU_SAMPLE_DATA !== "1" && isStoredKey(key) &&
    selectedSeasons(env.FOOTSIMU_STORED_SEASONS ?? (seasonRoot(env) === "data" ? "all:2026,estaduais:2027" : "")).includes(key);
}

/** A calendar rollover alone cannot activate an unreviewed year. */
export function reviewedYear(code: string, current: number) {
  if (isStoredKey(code + ":" + current)) return current;
  const years = storedKeys.filter(key => key.startsWith(code + ":")).map(key => Number(key.split(":")[1]));
  if (!years.length) throw new Error("No reviewed season for " + code);
  const started = years.filter(year => year <= current);
  return started.length ? Math.max(...started) : Math.min(...years);
}

// A preview must be able to run before its seed files reach main. Prebuilt
// UAT previews may not have a Vercel Git SHA.
function repositorySource(root: string | undefined) {
  if (root && root !== "data") {
    const source = publishedSource({ FOOTSIMU_DATA_URL: root });
    if (!source && root.toLowerCase() !== "off") throw new Error("Invalid FOOTSIMU_SEASON_URL");
    return source;
  }
  if (process.env.VERCEL_ENV === "preview" && !process.env.FOOTSIMU_DATA_URL) {
    const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? "";
    const ref = /^[a-f0-9]{40}$/.test(sha) ? sha : "uat";
    return { base: DEFAULT_DATA_URL.replace(/main$/, ref) };
  }
  return publishedSource();
}

const archiveHashes: Record<string, string> = archives;

/** Previous seasons are immutable. Their reviewed hash is part of the cache
 * key, so a changed file can never be used with the wrong deployment. */
export async function readArchivedSeason(league: LeagueConfig, year: number): Promise<LeagueData | undefined> {
  const key = league.code + ":" + year;
  if (isStoredKey(key)) return (await readStoredSeason(league, year)).data;
  const hash = archiveHashes[key];
  if (!hash) return;
  const source = repositorySource(process.env.FOOTSIMU_SEASON_URL?.trim());
  const load = async () => {
    const text = source
      ? await fetchSeasonArchive(source, league.code, year)
      : await readFile(/* turbopackIgnore: true */ process.cwd() + "/src/data/seasons/" + league.code + "/" + year + ".json", "utf8");
    if (sha256(text) !== hash) throw new Error("Incorrect archived season " + key);
    return JSON.parse(text) as LeagueData;
  };
  return memoPerRequest("archive-season:" + key, async () => {
    if (!source) return load();
    try {
      countRead("league-data");
      return await unstable_cache(keyedByParts(load), ["season-archive", cacheScope(), key, hash], {
        revalidate: false,
      })();
    } catch (error) {
      if (error instanceof Error && error.message.includes("incrementalCache missing")) return load();
      throw error;
    }
  });
}

const seasons = new Map<string, Promise<StoredSeason>>();
const draws = new Map<string, Promise<CupDraw>>();

export function readStoredSeason(league: LeagueConfig, year: number): Promise<StoredSeason> {
  return readPublication(league, year, seasons, (raw, overrides) => parseStoredSeason(league, year, raw, overrides));
}

export function readStoredCup(cup: CupConfig, year: number): Promise<CupDraw> {
  return readPublication(cup, year, draws, (raw, overrides) => parseStoredCup(cup, year, raw, overrides));
}

function readPublication<T>(
  competition: Competition, year: number, localCache: Map<string, Promise<T>>,
  parse: (raw: unknown, overrides: unknown) => T,
): Promise<T> {
  const { code } = competition;
  const cup = isCup(competition);
  const key = code + ":" + year;
  if (!isStoredKey(key)) throw new Error("No stored season for " + key);
  // Use the same source policy as snapshots, with a separate optional root
  // for the data branch. A local build needs no network or Runtime Cache.
  // A separate public data branch must never receive another source's token.
  const root = seasonRoot(process.env);
  const branch = usesSeasonBranch(code, year);
  const source = branch ? { base: SEASON_BRANCH_URL } : repositorySource(root);
  if (!source) {
    if (!localCache.has(key)) localCache.set(key, localFiles(code, year).then(({ season, overrides }) => parse(season, overrides)));
    return localCache.get(key)!;
  }
  return memoPerRequest("stored:" + source.base + ":" + key, async () => {
    const load = async () => {
      const { season, overrides } = branch
        ? unpackSeason(await fetchSeasonBundle(code, year))
        : await fetchSeasonFiles(source, code, year);
      return parse(season, overrides);
    };
    const parts = ["stored-season", branch ? "bundle-v1" : "v1", cacheScope(), source.base, key, configFingerprint(cup ? [competition, cupLayouts[key]] : competition, code)];
    try {
      countRead(cup ? "cup-draw" : "league-data");
      return await unstable_cache(keyedByParts(load), parts, {
        tags: [(cup ? "cup:" : "league:") + code], revalidate: publishedKeepSeconds(),
      })();
    } catch (error) {
      if (error instanceof Error && error.message.includes("incrementalCache missing")) return load();
      // A failed regeneration keeps the previous good page. Do not replace
      // newer results or active corrections with an older local snapshot.
      throw error;
    }
  });
}
