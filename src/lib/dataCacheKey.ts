import { schedulesFor } from "./fixtureRegistry.ts";
import fixtureProviders from "../data/registry/fixtureProviders.json" with { type: "json" };
import { createHash } from "node:crypto";
import { CREST_FALLBACKS } from "../config/crests.ts";
import { TEAM_OVERRIDES } from "../config/teamOverrides.ts";
import { clubById, clubIdsForSeason, registeredSlug, registrySeason } from "./clubRegistry.ts";
import { competitionIds } from "../data/registry/competitions.ts";
import providers from "../data/registry/providerIds.json" with { type: "json" };
import { countWrite } from "./requestScope.ts";

/*
 * The data cache keys of the feeds' data as read (keptEspn and keptEspnGroups
 * in leagueData.ts, keptEspnCup in cupData.ts, keptStartCup in
 * myWorldStart.ts). Next's data cache outlives deployments, which is the
 * point: a deployment that reads the feed the same way reuses what the last
 * one read, instead of downloading every league's season again (they were
 * keyed by deployment until this file). What still has to keep an entry from
 * being reused:
 *
 * - How the feed is read: ESPN_PARSER_VERSION, by hand (below).
 * - What it's read with: the competition's config and the shared club
 *   tables (names, crests), fingerprinted automatically (configFingerprint),
 *   so adding a stage, a group or a club's name never needs a bump.
 * - Which season: the current season's year is in the key, so the season
 *   rollover (currentSeasonYear) starts new entries on its own.
 * - Where it runs: production deployments share their entries; each preview
 *   branch has its own; a local build has its own (cacheScope). A preview's
 *   experimental reading never lands in production's entries.
 *
 * Sample data, first-party leagues and football-data.org never go through
 * these keys.
 */

/**
 * Bump when a change could make data read before it wrong now: the parsing
 * in src/lib/espn.ts (espnFixtures, espnTeams, espnVenues, espnSplitSeason,
 * the deductions and groups readers), loadEspn and loadEspnGroups in
 * leagueData.ts, loadEspnCup in cupData.ts or startCup in myWorldStart.ts, or
 * the shape of what they return (LeagueData, CupData, StartCup). Not for a
 * change to a league's or cup's config, TEAM_OVERRIDES or CREST_FALLBACKS
 * (fingerprinted), or to what's done with the data afterwards (withXg,
 * withClubPages, the outlook: worked out on every read).
 */
export const ESPN_PARSER_VERSION = 1;

/**
 * Whose entries: "production" for every production deployment, a preview
 * branch's own ("preview:<branch>"), "development", or "local" (a build on a
 * machine, the e2e builds included).
 */
export function cacheScope(env: Record<string, string | undefined> = process.env): string {
  switch (env.VERCEL_ENV) {
    case "production":
      return "production";
    case "preview":
      return `preview:${env.VERCEL_GIT_COMMIT_REF || env.VERCEL_DEPLOYMENT_ID || "unknown"}`;
    case undefined:
    case "":
      return "local";
    default:
      return env.VERCEL_ENV;
  }
}

/** JSON with every object's keys in order, so the same config always gives the same text. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : v,
  );
}

const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

/** The shared club tables every competition's data is read with. */
const SHARED_TABLES = hash(stableJson({ overrides: TEAM_OVERRIDES, crests: CREST_FALLBACKS, rekeys: providers.espnAliases, events: fixtureProviders.espnAliases }));

// Include only the fields used to construct Teams. An editorial change to
// e.g. stadium capacity must not invalidate unrelated leagues or outlooks.
const fingerprints = new Map<string, string>();
function registryFingerprint(code: string): string {
  const prior = fingerprints.get(code);
  if (prior) return prior;
  const key = code as keyof typeof competitionIds;
  const rows = clubIdsForSeason(competitionIds[key], registrySeason).map(id => {
    const club = clubById(id);
    return [id, club?.name, club?.shortName, club?.tla, club?.crest, registeredSlug(key, id)];
  });
  const fingerprint = hash(JSON.stringify([rows, schedulesFor(code)]));
  fingerprints.set(code, fingerprint);
  return fingerprint;
}

export function configFingerprint(config: unknown, code?: string): string {
  return hash(`${stableJson(config)}|${SHARED_TABLES}|${code ? registryFingerprint(code) : ""}`);
}

/**
 * The key of a competition's data as read from ESPN: what it is ("league-data",
 * "cup-data"…), the parser version, the cache scope, the provider, the
 * competition's code, its season ("current-2026" for the season being played
 * as of now, or the years asked for) and its config's fingerprint.
 */
export function espnDataKey(
  kind: string,
  code: string,
  season: string,
  config: unknown,
  env: Record<string, string | undefined> = process.env,
  version: number = ESPN_PARSER_VERSION,
): string[] {
  return [kind, `parser-${version}`, cacheScope(env), "espn", code, season, configFingerprint(config, code)];
}

/**
 * A data-cache callback keyed by its key parts alone. Next's unstable_cache
 * keys an entry by the callback's source text (`cb.toString()`) as well as
 * its key parts, and the source is the compiled one: the same module built
 * into the pages' bundle and into the route handlers' (the cards, the impact
 * answer) comes out with different minified names, so a card never found the
 * league data and season run its pages had stored, and on a miss downloaded
 * the season and ran the 10,000 seasons again under keys of its own. With a
 * fixed source text, every bundle reads the same entry; the key parts (each
 * starting with what the entry is: "league-data", "league-outlook"…) tell
 * entries apart.
 */
export function keyedByParts<T extends (...args: never[]) => unknown>(fn: T): T {
  // Also where a write is counted (#222): this runs only when the read missed and the entry is being made. Nothing is
  // counted for a loader that throws (a peek, an unsettled game): unstable_cache stores nothing then.
  const counted = (async (...args: Parameters<T>) => {
    const value = await fn(...args);
    countWrite();
    return value;
  }) as unknown as T;
  Object.defineProperty(counted, "toString", { value: () => "footsimu-data-cache" });
  return counted;
}
