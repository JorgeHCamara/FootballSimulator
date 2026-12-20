import { SEASON_BRANCH_URL, unpackSeason, isPilot, type PilotKey } from "./seasonFiles.ts";
import { unstable_cache } from "next/cache.js";
import type { LeagueConfig } from "../config/leagues.ts";
import { cacheScope, configFingerprint, keyedByParts } from "./dataCacheKey.ts";
import { fetchSeasonBundle, fetchSeasonFiles, publishedKeepSeconds, publishedSource } from "./publishedData.ts";
import { countRead, memoPerRequest } from "./requestScope.ts";
import { parseStoredSeason, type StoredSeason } from "./storedSeason.ts";

// Explicit imports keep the pilot server-only and limit it to reviewed seasons.
// Enable only after the corresponding data branch publication is verified.
const pilots = {
  "PL:2026": async () => ({
    season: (await import("../data/seasons/PL/2026.json", { with: { type: "json" } })).default,
    overrides: (await import("../data/overrides/PL.json", { with: { type: "json" } })).default,
  }),
  "BSA:2026": async () => ({
    season: (await import("../data/seasons/BSA/2026.json", { with: { type: "json" } })).default,
    overrides: (await import("../data/overrides/BSA.json", { with: { type: "json" } })).default,
  }),
} satisfies Record<PilotKey, () => Promise<{ season: unknown; overrides: unknown }>>;

export function useStoredSeason(code: string, year: number, env: Record<string, string | undefined> = process.env) {
  const key = code + ":" + year;
  return env.FOOTSIMU_SAMPLE_DATA !== "1" && isPilot(key) &&
    (env.FOOTSIMU_STORED_SEASONS ?? "").split(",").some(item => item.trim() === key);
}

const bundled = new Map<string, Promise<StoredSeason>>();

export function readStoredSeason(league: LeagueConfig, year: number): Promise<StoredSeason> {
  const { code } = league;
  const key = code + ":" + year;
  if (!isPilot(key)) throw new Error("No pilot for " + key);
  const local = pilots[key];
  // Use the same source policy as snapshots, with a separate optional root
  // for the data branch. A local build needs no network or Runtime Cache.
  // A separate public data branch must never receive another source's token.
  const root = process.env.FOOTSIMU_SEASON_URL?.trim();
  const branch = root === "data";
  const source = branch ? { base: SEASON_BRANCH_URL } : root ? publishedSource({ FOOTSIMU_DATA_URL: root }) : publishedSource();
  if (root && !source && root.toLowerCase() !== "off") throw new Error("Invalid FOOTSIMU_SEASON_URL");
  if (!source) {
    if (!bundled.has(key)) bundled.set(key, local().then(({ season, overrides }) => parseStoredSeason(league, year, season, overrides)));
    return bundled.get(key)!;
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
      // newer results or active corrections with an older bundled snapshot.
      throw error;
    }
  });
}
