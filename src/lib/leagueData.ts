import { readStoredSeason, readArchivedSeason, reviewedYear } from "./seasonStore.ts";
import { hasCanonicalIds } from "./canonicalIds.ts";
import { registeredSlug, registryId } from "./clubRegistry.ts";
import type { BerthHolder } from "./berthHolders.ts";
import { gamesPerTeam, seasonsOf, type LeagueConfig } from "../config/leagues.ts";
import type { Fixture, Team } from "../engine/types.ts";
import type { EspnEvent } from "./espnFacts.ts";
import { sampleLeague } from "./sampleLeague.ts";
import { firstPartyData } from "./firstParty.ts";
import { withClubPages } from "./clubs.ts";
import { ratingXgWeight } from "../engine/ratings.ts";
import { readXg } from "./xgStore.ts";
import { isCacheOnly, isNotCached, refuseWork } from "./cacheOnly.ts";
import { espnDataKey } from "./dataCacheKey.ts";
import { safetyNetSeconds } from "./costChoices.ts";
import { realChampion } from "../engine/playoffs.ts";
import { memoPerRequest } from "./requestScope.ts";

export interface LeagueData {
  teams: Team[];
  fixtures: Fixture[];
  /** Display label, e.g. "2026/27" or "2026". */
  season: string;
  /** Stable key for saved predictions: a new season starts with a clean slate. */
  seasonKey: string;
  /** The year the season starts (2026 = 2026/27): its starting ratings (src/data/priors). */
  seasonYear?: number;
  source: "live" | "sample";
  /** Real post-season games (e.g. play-off legs) once the feed lists them. */
  postseason?: Fixture[];
  /**
   * A new season shown before its calendar is all out (issue #177, src/lib/unscheduled.ts): the games it still owes,
   * for the simulations only (the season's chances), never shown as games. Replaced by the real ones as they come.
   */
  unscheduled?: Fixture[];
  /**
   * The season's continental berths won outside the table (issue #195: the Copa do Brasil's finalists, the
   * Libertadores champion), for a league whose places they move (src/config/berths.ts). Set by withBerths
   * (src/lib/berthData.ts), never stored with the league's own data.
   */
  berths?: BerthHolder[];
  /** Clubs of each separate table (MLS conferences), in the league config's group order. */
  groups?: { id: string; teamIds: number[] }[];
  /**
   * Every tournament of the season when it has several (Argentina: Apertura,
   * Clausura), in the config's order (latest first). The fields above are the
   * current one's.
   */
  tournaments?: Tournament[];
  /** Points deducted in the current table (ESPN's standings), by club. */
  deductions?: Record<number, number>;
  /** A split league: the first phase's games by ESPN's stage tag (see `split.espnStage`). */
  firstPhaseIds?: number[];
  /** Where the data came from ("first-party": the site's own committed data). */
  provider?: "espn" | "football-data" | "first-party";
  /**
   * Order of clubs level on every criterion the site counts, by the league's
   * next ones (Série C: fewer red, then yellow cards), for the table.
   */
  fallbackOrder?: number[];
  /** Each game's ground, by fixture id, when the feed names it (match pages). */
  venues?: Record<number, string>;
  /**
   * Each played game's xG (home, away) by fixture id, for a league whose
   * ratings use it (LeagueConfig.ratingXgWeight); games ESPN has none for are
   * left out (their goals count alone).
   */
  xg?: Record<number, readonly [number, number]>;
  /**
   * The season's promotion games once played (Primera B's grand final and
   * play-off, see LeagueConfig.promotionPath), each tagged with which it is.
   */
  promotionGames?: (Fixture & { phase: "grandFinal" | "playoff" })[];
}

export interface Tournament {
  /** ESPN's stage of its table, e.g. "torneo-apertura". */
  id: string;
  /** e.g. "Apertura". */
  name: string;
  /** e.g. "Apertura 2026". */
  season: string;
  fixtures: Fixture[];
  postseason?: Fixture[];
  seasonKey: string;
  /** Its separate tables, when the tournament has them (`EspnStages.groups`), in the config's order. */
  groups?: { id: string; teamIds: number[] }[];
}

/**
 * Groups of a tournament from its games: clubs that play each other are in the
 * same group (connected clubs), ordered by their lowest club id.
 */
export function inferGroups(fixtures: readonly Fixture[], ids: readonly string[]): { id: string; teamIds: number[] }[] {
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    const p = parent.get(x) ?? x;
    if (p === x) return x;
    const root = find(p);
    parent.set(x, root);
    return root;
  };
  for (const f of fixtures) {
    parent.set(f.homeId, find(f.homeId));
    parent.set(f.awayId, find(f.awayId));
    parent.set(find(f.homeId), find(f.awayId));
  }
  const components = new Map<number, number[]>();
  for (const id of parent.keys()) components.set(find(id), [...(components.get(find(id)) ?? []), id]);
  const sorted = [...components.values()].map((g) => g.sort((a, b) => a - b)).sort((a, b) => a[0]! - b[0]!);
  return sorted.slice(0, ids.length).map((teamIds, i) => ({ id: ids[i]!, teamIds }));
}

/** How long a league's cached data is kept without the route. */
export const KEEP_WITHOUT_ROUTE_SECONDS = 3600;

/** How long with the route on: only a safety net for when its job doesn't run (new results come in through the route). 24 hours with choice A (src/lib/costChoices.ts). */
export const KEEP_WITH_ROUTE_SECONDS = 21600;

/** How long a league's cached data is kept: long while the route brings new results in (REVALIDATE_TOKEN set: six hours, 24 with choice A), an hour without. */
export const leagueDataKeepSeconds = (env: Record<string, string | undefined> = process.env) => (env.REVALIDATE_TOKEN ? safetyNetSeconds(env) : KEEP_WITHOUT_ROUTE_SECONDS);

const isBuildPhase = () => process.env.NEXT_PHASE === "phase-production-build";

/** keptEspn's key: the current season's (by its year as of `now`) or the years asked for (see src/lib/dataCacheKey.ts). */
export function keptLeagueKey(league: LeagueConfig, years?: readonly number[], now = new Date(), env: Record<string, string | undefined> = process.env): string[] {
  return espnDataKey("league-data", league.code, years ? years.join(",") : `current-${currentSeasonYear(league, now)}`, league, env);
}

const inflight = new Map<string, Promise<LeagueData>>();
const baseInflight = new Map<string, Promise<LeagueData>>();

export function seasonLabel(season: { startDate: string; endDate: string }): string {
  const start = season.startDate.slice(0, 4);
  const end = season.endDate.slice(0, 4);
  return start === end ? start : `${start}/${end.slice(2)}`;
}

/** The season currently being played, by its starting year (2026 = 2026/27). */
export function currentSeasonYear(league: LeagueConfig, now = new Date()): number {
  const year = now.getUTCFullYear();
  // Split seasons start in August; from June on, try the new season first.
  return seasonsOf(league) === "split" && now.getUTCMonth() < 5 ? year - 1 : year;
}
/**
 * May a new season be shown from its first round (issue #177)? A calendar year's league of one double round robin
 * (the Brasileirão, Série B, Chile: no groups, stages, split or weekly rounds), this year's season, its first round
 * published in full. Split seasons (August–May), tournaments and groups keep the half-published rule.
 */
export function earlyRollover(league: LeagueConfig, year: number, current: number, fixtures: readonly Fixture[]): boolean {
  const feed = league.espn;
  if (!feed || feed.seasons !== "calendar" || year !== current || feed.stages || feed.weeklyRounds || league.groups || league.split) return false;
  if (gamesPerTeam(league) !== 2 * (league.teams - 1)) return false;
  return fixtures.filter((f) => f.matchday === 1).length >= league.teams / 2;
}

/** Is a season over: every league game played and, for a league with a play-off, its last game decided? */
export function seasonOver(league: Pick<LeagueConfig, "playoff">, data: Pick<LeagueData, "fixtures" | "postseason">): boolean {
  if (!data.fixtures.length || data.fixtures.some((f) => !f.result)) return false;
  if (!league.playoff) return true;
  const games = data.postseason ?? [];
  return games.length > 0 && games.every((f) => f.result) && realChampion(games) !== null;
}

/** Abandoned games whose score stood (EspnFeed.resultsStand) count as played, with that score. */
export function standingResults(events: EspnEvent[], ids: readonly string[] | undefined): EspnEvent[] {
  if (!ids?.length) return events;
  const stand = new Set(ids);
  return events.map((e) => (stand.has(e.id) ? { ...e, status: { ...e.status, type: { ...e.status.type, completed: true, state: "post" } } } : e));
}

/** A flaky ESPN call, tried up to three times (0.4s, then 1.2s apart). */
export async function withRetry<T>(load: () => Promise<T>, delays: readonly number[] = [400, 1200]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await load();
    } catch (error) {
      if (attempt >= delays.length || isNotCached(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
}

/** Outside a Next.js server or build (scripts, tests) there is no data cache. */
export const noDataCache = (error: unknown) => error instanceof Error && error.message.includes("incrementalCache missing");

function loadSample(league: LeagueConfig): LeagueData {
  const { teams, fixtures } = sampleLeague(league);
  const year = new Date().getUTCFullYear();
  // Sample groups: the clubs split evenly, in order.
  const size = league.groups ? Math.ceil(teams.length / league.groups.length) : 0;
  // A split league's optional groups (Greece) aren't out yet: they're generated from the table.
  const groups = league.split && league.groupsOptional ? undefined : league.groups?.map((g, i) => ({ id: g.id, teamIds: teams.slice(i * size, (i + 1) * size).map((t) => t.id) }));
  // Several tournaments a season (Argentina): the current one as above, and an
  // earlier one fully played, its fixture ids and dates moved clear of it.
  const sets = league.espn?.stages && !("table" in league.espn.stages) ? league.espn.stages : [];
  let tournaments: Tournament[] | undefined;
  if (sets.length > 1) {
    // Earlier tournaments: fully played, each with its own fixture ids and
    // dates, and a final already played (club 1 beat club 2) for the annual
    // table's champion pass-down.
    const month = 30 * 24 * 60 * 60 * 1000;
    const played = sampleLeague(league, 1).fixtures;
    tournaments = sets.map((set, i) => {
      const own =
        i === 0
          ? fixtures
          : played.map((f) => ({ ...f, id: f.id + i * 100_000, utcDate: new Date(Date.parse(f.utcDate) - i * 6 * month).toISOString() }));
      const lastDate = own.reduce((max, f) => (f.utcDate > max ? f.utcDate : max), "");
      const final: Fixture = { id: 200_000 + i, matchday: 0, utcDate: lastDate, homeId: 1, awayId: 2, result: { home: 2, away: 1 } };
      return {
        id: set.table,
        name: set.name ?? set.table,
        season: `${set.name ?? ""} ${year}`.trim(),
        fixtures: own,
        ...(i === 0 ? {} : { postseason: [final] }),
        seasonKey: `${league.code}:sample:${set.table}`,
      };
    });
  }
  return {
    teams,
    fixtures,
    season: tournaments ? tournaments[0]!.season : `${year}`,
    seasonKey: tournaments ? tournaments[0]!.seasonKey : `${league.code}:sample`,
    source: "sample",
    ...(groups ? { groups } : {}),
    ...(tournaments ? { tournaments } : {}),
  };
}

/** Apply the same URL policy to current, archived, cache-only and direct reads.
 * Samples and legacy fallback seasons have their own number spaces. */
export function leagueClubPages(league: LeagueConfig, data: Pick<LeagueData, "teams" | "source" | "provider"> & { seasonKey?: string }) {
  return withClubPages(league, data.teams, team => {
    if (data.source === "sample") return undefined;
    if (data.provider === "football-data" && !hasCanonicalIds(data)) return team.slug;
    return registeredSlug(league.code, registryId(league.code, team.id));
  });
}

/** Load only FootSimu records. A failed read fails regeneration, preserving the last good page. */
export function getLeagueData(league: LeagueConfig): Promise<LeagueData> {
  // Share one request per league across the 3 language versions of its page and
  // their metadata. During a build the result is kept for the whole build; at
  // runtime only while the request is in flight, so hourly refreshes still fetch.
  // And within a request (the page, its metadata and every component that asks),
  // one load, keyed by the league's code (#222): each data-cache read is a billed
  // Runtime Cache read on Vercel, and a page asking twice read its league's data,
  // xG and outlook twice.
  return memoPerRequest(`league-data:${league.code}`, () => shared(inflight, league, () => getLeagueBase(league).then((data) => withXg(league, data))));
}

/**
 * The league's data without its stored xG: what the refresh job compares
 * (refreshVersion; the xG on both sides of that comparison is the same entry,
 * so it never decides it). Shared like getLeagueData's.
 */
export function getLeagueBase(league: LeagueConfig): Promise<LeagueData> {
  return shared(baseInflight, league, () => loadLeagueData(league).then((data) => ({ ...data, teams: leagueClubPages(league, data) })));
}

/** One load per league while it's in flight (for the whole build during one). */
function shared(map: Map<string, Promise<LeagueData>>, league: LeagueConfig, load: () => Promise<LeagueData>): Promise<LeagueData> {
  const pending = map.get(league.code);
  if (pending) return pending;
  // A card's cache-only read (src/lib/cacheOnly.ts) isn't shared: a page joining it would get its NotCached.
  if (isCacheOnly()) return load();
  const promise = load();
  map.set(league.code, promise);
  const forget = () => {
    if (!isBuildPhase()) map.delete(league.code);
  };
  promise.then(forget, () => map.delete(league.code));
  return promise;
}

/**
 * The season's played games' stored xG, for a league whose ratings use it
 * (the files are keyed by the adopted game ids). Every other league's data
 * is returned as it is.
 */
async function withXg(league: LeagueConfig, data: LeagueData): Promise<LeagueData> {
  if (data.source !== "live" || !hasCanonicalIds(data) || !(ratingXgWeight(league) > 0)) return data;
  return attachXg(data, await readXg(league.code));
}

/** The stored xG of the data's played games (by ESPN game id), as LeagueData.xg; the data as it is when none has any. */
export function attachXg(data: LeagueData, stored: Readonly<Record<number, readonly [number, number]>>): LeagueData {
  const games = [...data.fixtures, ...(data.postseason ?? []), ...(data.tournaments ?? []).flatMap((t) => [...t.fixtures, ...(t.postseason ?? [])])];
  const xg: Record<number, readonly [number, number]> = {};
  for (const f of games) if (f.result && stored[f.id]) xg[f.id] = stored[f.id]!;
  return Object.keys(xg).length ? { ...data, xg } : data;
}

/** There is no second live source for a refresh to consult. */
export function freshLeagueData(league: LeagueConfig, { xg = true }: { xg?: boolean } = {}) {
  return xg ? getLeagueData(league) : getLeagueBase(league);
}

async function loadLeagueData(league: LeagueConfig): Promise<LeagueData> {
  if (league.firstParty) return firstPartyData(league);
  if (process.env.FOOTSIMU_SAMPLE_DATA === "1") return loadSample(league);
  return (await readStoredSeason(league, reviewedYear(league.code, currentSeasonYear(league)))).data;
}

export async function getPastSeasonData(league: LeagueConfig, year: number): Promise<LeagueData | undefined> {
  if (league.firstParty || process.env.FOOTSIMU_SAMPLE_DATA === "1") return;
  const data = await readArchivedSeason(league, year);
  if (data) return { ...data, teams: leagueClubPages(league, data) };
}

/** Read independently of the page's inflight copy for settled records and odds archives. */
export async function uncachedLeagueData(league: LeagueConfig, year?: number): Promise<LeagueData | undefined> {
  if (year !== undefined) return getPastSeasonData(league, year);
  const data = await loadLeagueData(league);
  return { ...data, teams: leagueClubPages(league, data) };
}

export function sourceData(league: LeagueConfig, year?: number): Promise<LeagueData | undefined> {
  refuseWork("season from source");
  return uncachedLeagueData(league, year);
}
