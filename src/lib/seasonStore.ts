import { readFile } from "node:fs/promises";
import { SEASON_BRANCH_URL, unpackSeason, isStoredKey, selectedSeasons } from "./seasonFiles.ts";
import { unstable_cache } from "next/cache.js";
import type { LeagueConfig } from "../config/leagues.ts";
import { cacheScope, configFingerprint, keyedByParts } from "./dataCacheKey.ts";
import { fetchSeasonBundle, fetchSeasonFiles, publishedKeepSeconds, publishedSource } from "./publishedData.ts";
import { countRead, memoPerRequest } from "./requestScope.ts";
import { parseStoredSeason, type StoredSeason } from "./storedSeason.ts";

// The local review path reads the checkout. Published deployments use the
// remote source and should not carry 34 backup seasons in every function.
async function localFiles(code: string, year: number) {
  const root = process.cwd() + "/src/data/";
  const [season, overrides] = await Promise.all([
    readFile(/* turbopackIgnore: true */ root + "seasons/" + code + "/" + year + ".json", "utf8"),
    readFile(/* turbopackIgnore: true */ root + "overrides/" + code + ".json", "utf8"),
  ]);
  return { season: JSON.parse(season) as unknown, overrides: JSON.parse(overrides) as unknown };
}

export function useStoredSeason(code: string, year: number, env: Record<string, string | undefined> = process.env) {
  const key = code + ":" + year;
  return env.FOOTSIMU_SAMPLE_DATA !== "1" && isStoredKey(key) &&
    selectedSeasons(env.FOOTSIMU_STORED_SEASONS ?? "").includes(key);
}

const localCache = new Map<string, Promise<StoredSeason>>();

export function readStoredSeason(league: LeagueConfig, year: number): Promise<StoredSeason> {
  const { code } = league;
  const key = code + ":" + year;
  if (!isStoredKey(key)) throw new Error("No stored season for " + key);
  // Use the same source policy as snapshots, with a separate optional root
  // for the data branch. A local build needs no network or Runtime Cache.
  // A separate public data branch must never receive another source's token.
  const root = process.env.FOOTSIMU_SEASON_URL?.trim();
  const branch = root === "data";
  const source = branch ? { base: SEASON_BRANCH_URL } : root ? publishedSource({ FOOTSIMU_DATA_URL: root }) : publishedSource();
  if (root && !source && root.toLowerCase() !== "off") throw new Error("Invalid FOOTSIMU_SEASON_URL");
  if (!source) {
    if (!localCache.has(key)) localCache.set(key, localFiles(code, year).then(({ season, overrides }) => parseStoredSeason(league, year, season, overrides)));
    return localCache.get(key)!;
  }
  return memoPerRequest("stored:" + source.base + ":" + key, async () => {
    const load = async () => {
      const { season, overrides } = branch
        ? unpackSeason(await fetchSeasonBundle(code, year))
        : await fetchSeasonFiles(source, code, year);
      return parseStoredSeason(league, year, season, overrides);
    };
    const parts = ["stored-season", branch ? "bundle-v1" : "v1", cacheScope(), source.base, key, configFingerprint(league, code)];
    try {
      countRead("league-data");
      return await unstable_cache(keyedByParts(load), parts, {
        tags: ["league:" + code], revalidate: publishedKeepSeconds(),
      })();
    } catch (error) {
      if (error instanceof Error && error.message.includes("incrementalCache missing")) return load();
      // A failed regeneration keeps the previous good page. Do not replace
      // newer results or active corrections with an older local snapshot.
      throw error;
    }
  });
}
