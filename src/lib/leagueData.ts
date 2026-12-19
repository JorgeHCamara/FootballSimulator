import { espnClubId } from "./providerIds.ts";
import { footballDataTeams, registeredSlug, registeredTeams, registryId } from "./clubRegistry.ts";
// The file itself (".js"): these modules also run outside Next (scripts, tests), whose Node needs the extension.
import { unstable_cache } from "next/cache.js";
import type { BerthHolder } from "./berthHolders.ts";
import { gamesPerTeam, isStage, seasonsOf, type EspnStages, type LeagueConfig } from "../config/leagues.ts";
import { applyTeamOverrides } from "../config/teamOverrides.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { EspnError, espnFixtures, espnSplitSeason, espnTeams, espnVenues, fetchEspnDeductions, fetchEspnGroups, fetchEspnSeason, ESPN_TIMEOUT_MS, type EspnEvent, type EspnInit } from "./espn.ts";
import { FootballDataError, fetchMatches, mapMatches, seasonOf, teamsFromMatches, type ApiSeason } from "./footballData.ts";
import { sampleLeague } from "./sampleLeague.ts";
import { firstPartyData } from "./firstParty.ts";
import { withClubPages } from "./clubs.ts";
import { ratingXgWeight } from "../engine/ratings.ts";
import { readXg } from "./xgStore.ts";
import { isCacheOnly, isNotCached, refuseWork } from "./cacheOnly.ts";
import { espnDataKey, keyedByParts } from "./dataCacheKey.ts";
import { safetyNetSeconds } from "./costChoices.ts";
import { realChampion } from "../engine/playoffs.ts";
import { unscheduledGames } from "./unscheduled.ts";
import { countRead, memoPerRequest } from "./requestScope.ts";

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
  /** Where the data came from (ESPN's game ids differ from football-data.org's; "first-party": the site's own committed data). */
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

/** Server responses are cached for an hour, well inside the free tier's rate limit. */
const REVALIDATE_SECONDS = 3600;

/** How long a league's cached ESPN data is kept without the route (an hour, as before it; and football-data.org's leagues, which the route doesn't check). */
export const KEEP_WITHOUT_ROUTE_SECONDS = 3600;

/** How long with the route on: only a safety net for when its job doesn't run (new results come in through the route). 24 hours with choice A (src/lib/costChoices.ts). */
export const KEEP_WITH_ROUTE_SECONDS = 21600;

/** How long a league's cached ESPN data is kept: long while the route brings new results in (REVALIDATE_TOKEN set: six hours, 24 with choice A), an hour without. */
export const leagueDataKeepSeconds = (env: Record<string, string | undefined> = process.env) => (env.REVALIDATE_TOKEN ? safetyNetSeconds(env) : KEEP_WITHOUT_ROUTE_SECONDS);

const isBuildPhase = () => process.env.NEXT_PHASE === "phase-production-build";

/** How long last season's data is kept: it doesn't change any more (a day, so a correction still comes in). */
const PAST_SEASON_KEEP_SECONDS = 86400;

/**
 * A league's ESPN data, kept in the data cache as read (about 50–100 KB),
 * not as ESPN sends it: a season's scoreboard is 4–6 MB, and Next's data
 * cache keeps no fetch over 2 MB, so it was downloaded and read again on every
 * render, and the copy /api/revalidate/leagues compares with was never a kept
 * one. Inside the cached function ESPN's requests skip the data cache (Next
 * treats them as no-store there). Tagged with the league's data tag, so the
 * route expires it with the league's pages when new results are in. A load
 * that fails isn't kept. Keyed by how it's read, not by deployment, so a new
 * deployment reuses it (see src/lib/dataCacheKey.ts: when to bump
 * ESPN_PARSER_VERSION); the current season's key carries its year, so the
 * season rollover starts a new entry.
 */
async function keptEspn(league: LeagueConfig, years: readonly number[] | undefined, keepSeconds: number): Promise<LeagueData> {
  const load = () => loadEspn(league, years);
  try {
    countRead("league-data");
    return await unstable_cache(keyedByParts(load), keptLeagueKey(league, years), { tags: [`league:${league.code}`], revalidate: keepSeconds })();
  } catch (error) {
    if (noDataCache(error)) return load();
    throw error;
  }
}

/** keptEspn's key: the current season's (by its year as of `now`) or the years asked for (see src/lib/dataCacheKey.ts). */
export function keptLeagueKey(league: LeagueConfig, years?: readonly number[], now = new Date(), env: Record<string, string | undefined> = process.env): string[] {
  return espnDataKey("league-data", league.code, years ? years.join(",") : `current-${currentSeasonYear(league, now)}`, league, env);
}

const inflight = new Map<string, Promise<LeagueData>>();
const baseInflight = new Map<string, Promise<LeagueData>>();

export function seasonLabel(season: Pick<ApiSeason, "startDate" | "endDate">): string {
  const start = season.startDate.slice(0, 4);
  const end = season.endDate.slice(0, 4);
  return start === end ? start : `${start}/${end.slice(2)}`;
}

async function loadLive(league: LeagueConfig, apiKey: string): Promise<LeagueData> {
  // One request per league: teams and season come embedded in the matches.
  // Build workers fetch in parallel and can hit the 10 requests/minute limit, so
  // the build waits for the limit to reset. At runtime a stale page is fine, so fail fast.
  const { matches } = await fetchMatches(
    league.code,
    apiKey,
    { next: { revalidate: REVALIDATE_SECONDS, tags: [`league:${league.code}`] } },
    { maxRetries: isBuildPhase() ? 2 : 0 },
  );
  // Knockout games after the regular season (e.g. Championship play-offs) feed the
  // play-off bracket instead of the table.
  const isLeague = (m: (typeof matches)[number]) => !m.stage || m.stage === "REGULAR_SEASON";
  const fixtures = mapMatches(matches.filter(isLeague));
  const postseason = mapMatches(matches.filter((m) => !isLeague(m)).map((m) => ({ ...m, matchday: m.matchday ?? 0 })));
  if (fixtures.length === 0) throw new Error(`No fixtures returned for ${league.code}`);
  const season = seasonOf(matches) ?? {
    id: 0,
    startDate: fixtures[0]!.utcDate,
    endDate: fixtures.at(-1)!.utcDate,
  };
  return {
    teams: footballDataTeams(league.code, Number(season.startDate.slice(0, 4)),
      applyTeamOverrides(teamsFromMatches(matches.filter(isLeague)), { league: league.code })),
    fixtures,
    season: seasonLabel(season),
    seasonKey: `${league.code}:${season.id || season.startDate.slice(0, 4)}`,
    seasonYear: Number(season.startDate.slice(0, 4)),
    source: "live",
    provider: "football-data",
    ...(postseason.length ? { postseason } : {}),
  };
}

/** The season currently being played, by its starting year (2026 = 2026/27). */
export function currentSeasonYear(league: LeagueConfig, now = new Date()): number {
  const year = now.getUTCFullYear();
  // Split seasons start in August; from June on, try the new season first.
  return seasonsOf(league) === "split" && now.getUTCMonth() < 5 ? year - 1 : year;
}

/**
 * ESPN's public feed: the main source for every league (no key, no tight rate
 * limit). football-data.org is the fallback, except for Série B.
 * Until at least half of a new season's fixtures are published, the previous
 * season is shown.
 */
async function loadEspn(league: LeagueConfig, years?: readonly number[], fresh = false, limits: Pick<EspnInit, "timeoutMs" | "perf"> = {}): Promise<LeagueData> {
  const feed = league.espn;
  if (!feed) throw new Error(`${league.code} has no ESPN feed`);
  const { slug, seasons, weeklyRounds } = feed;
  // `fresh`: straight from ESPN, past the data cache (see freshLeagueData). Otherwise called inside keptEspn,
  // which keeps the data as read: Next makes these requests no-store there.
  // `limits`: the refresh route's per-request timeout and [perf] lines (freshLeagueData), on fresh loads only.
  const init: EspnInit = fresh ? { cache: "no-store", ...limits } : { next: { revalidate: leagueDataKeepSeconds(), tags: [`league:${league.code}`] } };
  const perTeam = gamesPerTeam(league);
  const current = currentSeasonYear(league);
  for (const year of years ?? [current, current - 1]) {
    let all = standingResults(await fetchEspnSeason(slug, year, seasons, init), feed.resultsStand);
    // Optional groups (a split later in the season): one table until they exist.
    const groups = league.groups
      ? await keptEspnGroups(league, year, init, fresh).catch((error) => {
          if (league.groupsOptional) return undefined;
          throw error;
        })
      : undefined;
    // The tournament to show: the first listed (latest) with at least half its
    // table published; a single tournament is always used.
    const stageSets = feed.stages === undefined ? [] : "table" in feed.stages ? [feed.stages] : [...feed.stages];
    const tableGames = (set: EspnStages) => all.filter((e) => isStage(e.season?.slug, set.table)).length;
    const stages = stageSets.find((set) => stageSets.length === 1 || tableGames(set) >= (league.teams * perTeam) / 4) ?? stageSets.at(-1);
    if (groups) {
      // Only games between member clubs: drops exhibitions such as the MLS All-Star game.
      // With stages, only the tables': knockout games can bring in clubs from
      // another competition (Sudamericana: the Libertadores third-placed clubs).
      const members = new Set(groups.flatMap((g) => g.teamIds));
      const isMember = (id: string | undefined) => id !== undefined && members.has(espnClubId(id));
      const isTable = (slug: string | undefined) => stageSets.length === 0 || stageSets.some((set) => isStage(slug, set.table));
      all = all.filter((e) => !isTable(e.season?.slug) || (e.competitions[0]?.competitors ?? []).every((c) => isMember(c.team.id)));
    }
    const yearLabel = seasons === "split" ? `${year}/${String(year + 1).slice(2)}` : String(year);
    // ESPN and football-data.org use different match ids, so each source keeps
    // its own saved predictions (Série B has only ever used ESPN).
    const baseKey = league.espnOnly ? `${league.code}:${year}` : `${league.code}:espn:${year}`;
    // Games after a club's full league schedule are post-season (play-offs);
    // they feed the play-off bracket, or are left out when the site has none.
    const split = (set: EspnStages | undefined) =>
      set
        ? {
            league: all.filter((e) => isStage(e.season?.slug, set.table)),
            postseason: all.filter((e) => set.knockout.includes(e.season?.slug ?? "")),
          }
        : espnSplitSeason(all, perTeam);
    // Cancelled play-off games (e.g. a series' unneeded game 3) are left out.
    const realPostseason = (events: EspnEvent[]) => espnFixtures(events.filter((e) => e.status.type.name !== "STATUS_CANCELED"));
    const { league: events, postseason } = split(stages);
    const fixtures = espnFixtures(events, weeklyRounds ? { weekly: true } : { roundCount: perTeam });
    // Skip a year until at least half of its games are published, unless it's a calendar year's new season of one
    // double round robin (the Brasileirão) with its first round out and the last season over (issue #177): then it's
    // shown from its first round, the games it still owes standing in for the unpublished ones (src/lib/unscheduled.ts).
    let unscheduled: Fixture[] = [];
    if (fixtures.length < (league.teams * perTeam) / 4) {
      if (years || !earlyRollover(league, year, current, fixtures)) continue;
      // The last season still on (or its play-off): that's the season to show (and the next year tried anyway).
      const previous = await loadEspn(league, [year - 1], fresh, limits).catch(() => undefined);
      if (previous && !seasonOver(league, previous)) return previous;
      unscheduled = unscheduledGames(fixtures, perTeam);
      if (!unscheduled.length) continue;
    }
    // A season of several tournaments: each one with games, with its own predictions.
    const tournaments: Tournament[] = [];
    const tournamentEvents: EspnEvent[] = [];
    if (stageSets.length > 1) {
      for (const set of stageSets) {
        const parts = split(set);
        if (parts.league.length === 0) continue;
        tournamentEvents.push(...parts.league, ...parts.postseason);
        const own = espnFixtures(parts.league, { roundCount: set.gamesPerTeam ?? perTeam });
        const playoff = set.playoff === null ? undefined : (set.playoff ?? league.playoff);
        tournaments.push({
          id: set.table,
          name: set.name ?? set.table,
          season: set.name ? `${set.name} ${set.yearOffset !== undefined ? year + set.yearOffset : yearLabel}` : yearLabel,
          fixtures: set === stages && !set.gamesPerTeam ? fixtures : own,
          ...(playoff && parts.postseason.length ? { postseason: realPostseason(parts.postseason) } : {}),
          seasonKey: `${baseKey}:${set.table}`,
          ...(set.groups ? { groups: inferGroups(own, set.groups.map((g) => g.id)) } : {}),
        });
      }
    }
    // Deductions in ESPN's current standings: the current tournament's table.
    const deductions = feed.deductions
      ? await fetchEspnDeductions(slug, year, init).catch((error) => {
          console.warn(`${league.code}: no ESPN standings for deductions:`, error);
          return {};
        })
      : {};
    const splitStage = league.split?.espnStage;
    const firstPhaseIds = splitStage ? events.filter((e) => e.season?.slug === splitStage).map((e) => Number(e.id)) : [];
    return {
      // Knockout games can bring in clubs from outside the table (see above), which need names too.
      teams: registeredTeams(league.code,
        applyTeamOverrides(espnTeams(stages ? [...events, ...postseason, ...tournamentEvents] : events), { league: league.code }),
      ),
      fixtures,
      season: stages?.name ? `${stages.name} ${stages.yearOffset !== undefined ? year + stages.yearOffset : yearLabel}` : yearLabel,
      // Each tournament of a season (Apertura, Clausura) keeps its own predictions.
      seasonKey: `${baseKey}${stageSets.length > 1 && stages ? `:${stages.table}` : ""}`,
      seasonYear: year,
      source: "live",
      provider: "espn",
      venues: espnVenues([...events, ...tournamentEvents]),
      ...(league.playoff && postseason.length ? { postseason: realPostseason(postseason) } : {}),
      ...(unscheduled.length ? { unscheduled } : {}),
      ...(groups ? { groups } : {}),
      ...(tournaments.length > 1 ? { tournaments } : {}),
      ...(Object.keys(deductions).length ? { deductions } : {}),
      // Only when the split's games are out too (else every game is the first phase's anyway).
      ...(firstPhaseIds.length && firstPhaseIds.length < fixtures.length ? { firstPhaseIds } : {}),
    };
  }
  throw new Error(`No ${league.code} fixtures on ESPN for ${(years ?? [current, current - 1]).join(" or ")}`);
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

/**
 * The league's groups (MLS conferences: its pages need them), retried, and kept
 * in the data cache as the rest of its data (leagueDataKeepSeconds): when ESPN's standings fail (busy, a
 * rate limit), the last groups it gave stand instead of failing every page of
 * the league. A fresh load (freshLeagueData) asks ESPN itself.
 */
async function keptEspnGroups(league: LeagueConfig, year: number, init: EspnInit, fresh: boolean) {
  const load = () => withRetry(() => loadEspnGroups(league, year, init));
  if (fresh) return load();
  try {
    countRead("league-groups");
    return await unstable_cache(keyedByParts(load), espnDataKey("espn-groups", league.code, String(year), league), { tags: [`league:${league.code}`], revalidate: leagueDataKeepSeconds() })();
  } catch (error) {
    if (noDataCache(error)) return load();
    throw error;
  }
}

/** The league's groups (conferences) with their clubs, matched to the config by ESPN's group names. */
async function loadEspnGroups(league: LeagueConfig, year: number, init: EspnInit) {
  const espnGroups = await fetchEspnGroups(league.espn!.slug, year, init);
  return league.groups!.map((group) => {
    const found = espnGroups.find((g) => g.name.includes(group.espnName));
    if (!found || found.teamIds.length === 0) throw new Error(`${league.code}: no "${group.espnName}" group in ESPN standings for ${year}`);
    return { id: group.id, teamIds: found.teamIds };
  });
}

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
 * Samples reuse numbers. Fallback Teams carry their resolved slug because
 * their raw IDs belong to a different provider. */
export function leagueClubPages(league: LeagueConfig, data: Pick<LeagueData, "teams" | "source" | "provider">) {
  return withClubPages(league, data.teams, team => {
    if (data.source === "sample") return undefined;
    if (data.provider === "football-data") return team.slug;
    return registeredSlug(league.code, registryId(league.code, team.id));
  });
}

/**
 * Real data, in order of preference: ESPN's public feed, then football-data.org
 * (when FOOTBALL_DATA_API_KEY is set and the league is in its free tier). Generated
 * sample leagues are only used for local development and tests (offline, or
 * FOOTSIMU_SAMPLE_DATA=1). If every source fails during runtime regeneration the
 * error is thrown, so the previously generated (real) page stays in place; on a
 * Vercel build it fails the deployment, so the live site keeps its real data.
 */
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
 * (ESPN data only: the files are by ESPN game id). Every other league's data
 * is returned as it is.
 */
async function withXg(league: LeagueConfig, data: LeagueData): Promise<LeagueData> {
  if (data.source !== "live" || data.provider !== "espn" || !(ratingXgWeight(league) > 0)) return data;
  return attachXg(data, await readXg(league.code));
}

/** The stored xG of the data's played games (by ESPN game id), as LeagueData.xg; the data as it is when none has any. */
export function attachXg(data: LeagueData, stored: Readonly<Record<number, readonly [number, number]>>): LeagueData {
  const games = [...data.fixtures, ...(data.postseason ?? []), ...(data.tournaments ?? []).flatMap((t) => [...t.fixtures, ...(t.postseason ?? [])])];
  const xg: Record<number, readonly [number, number]> = {};
  for (const f of games) if (f.result && stored[f.id]) xg[f.id] = stored[f.id]!;
  return Object.keys(xg).length ? { ...data, xg } : data;
}

/**
 * The league's current data straight from ESPN, past the data cache (and
 * this server's in-flight requests): what the revalidation route
 * (src/app/api/revalidate/leagues) compares the cached copy with. Undefined
 * when ESPN fails; the cached copy itself with sample data.
 */
export async function freshLeagueData(league: LeagueConfig, { xg = true }: { xg?: boolean } = {}): Promise<LeagueData | undefined> {
  // Sample data, or a first-party league's committed season: nothing fresher to fetch.
  if (process.env.FOOTSIMU_SAMPLE_DATA === "1" || league.firstParty) return xg ? getLeagueData(league) : getLeagueBase(league);
  try {
    // Each ESPN request given up after ESPN_TIMEOUT_MS: the route then keeps the cached copy (refreshReason "unavailable").
    const data = await loadEspn(league, undefined, true, { timeoutMs: ESPN_TIMEOUT_MS, perf: true });
    const base = { ...data, teams: leagueClubPages(league, data) };
    return xg ? await withXg(league, base) : base;
  } catch (error) {
    console.warn(`${league.code}: no fresh ESPN data:`, error);
    return undefined;
  }
}

/**
 * A league's data read straight from its source (a season by its year, or the
 * current one), past the data cache and past this server's shared requests
 * (getLeagueData's): for a cached function's own use, such as a past round's
 * odds report (src/lib/oddsArchive.ts). Inside a cached function the data
 * cache is skipped anyway (Next bypasses a cache within a cache), and a
 * request started there must not be shared with a page being rendered: the
 * page wouldn't be tagged with the league's data tag, so new results wouldn't
 * refresh it. With sample data, the sample league; a first-party league's
 * committed season. Undefined when the source fails.
 */
export async function uncachedLeagueData(league: LeagueConfig, year?: number): Promise<LeagueData | undefined> {
  try {
    let data: LeagueData;
    if (league.firstParty || process.env.FOOTSIMU_SAMPLE_DATA === "1") {
      // Only the one season of their own.
      if (year !== undefined) return undefined;
      data = league.firstParty ? firstPartyData(league) : loadSample(league);
    } else {
      data = await loadEspn(league, year === undefined ? undefined : [year], true);
    }
    return { ...data, teams: leagueClubPages(league, data) };
  } catch (error) {
    console.warn(`${league.code}: no ${year ?? "current"} season straight from ESPN:`, error);
    return undefined;
  }
}

/** This server's straight-from-the-source reads (sourceData), a few minutes each. */
const sources = new Map<string, Promise<LeagueData | undefined>>();
const SOURCE_KEEP_MS = 300_000;

/**
 * A league's season straight from its source (uncachedLeagueData), shared by
 * this server for a few minutes: for frozen entries worked out inside a cached
 * function (a past round's odds report, a settled match's record), so a
 * crawler's visit to a league's old pages downloads its season once, not once
 * a page.
 */
export function sourceData(league: LeagueConfig, year?: number): Promise<LeagueData | undefined> {
  // Never for a card's cache-only read (src/lib/cacheOnly.ts): this is a download, and its answer is shared for minutes.
  refuseWork("season from source");
  const id = `${league.code}:${year ?? "current"}`;
  let promise = sources.get(id);
  if (!promise) {
    promise = uncachedLeagueData(league, year);
    sources.set(id, promise);
    const forget = () => setTimeout(() => sources.delete(id), SOURCE_KEEP_MS).unref?.();
    promise.then(forget, forget);
  }
  return promise;
}

const pastInflight = new Map<string, Promise<LeagueData | undefined>>();

/**
 * An earlier season of a league from ESPN (match pages of last season's
 * games, after the new season has taken over), or undefined when it can't be
 * loaded (or with sample data). Kept like the current season's (keptEspn), a
 * day at a time.
 */
export function getPastSeasonData(league: LeagueConfig, year: number): Promise<LeagueData | undefined> {
  // A first-party league has only its committed season (no feed to ask for another).
  if (process.env.FOOTSIMU_SAMPLE_DATA === "1" || league.firstParty) return Promise.resolve(undefined);
  const key = `${league.code}:${year}`;
  const pending = pastInflight.get(key);
  if (pending) return pending;
  // A card's cache-only read (src/lib/cacheOnly.ts): the kept season or NotCached, and not shared (a page joining it
  // would get its NotCached).
  if (isCacheOnly()) return keptEspn(league, [year], PAST_SEASON_KEEP_SECONDS).then((data) => ({ ...data, teams: leagueClubPages(league, data) }));
  const promise = keptEspn(league, [year], PAST_SEASON_KEEP_SECONDS).then(
    (data) => ({ ...data, teams: leagueClubPages(league, data) }),
    (error: unknown) => {
      console.warn(`${league.code}: no ${year} season on ESPN:`, error);
      return undefined;
    },
  );
  pastInflight.set(key, promise);
  promise.then(() => {
    if (!isBuildPhase()) pastInflight.delete(key);
  });
  return promise;
}

async function loadLeagueData(league: LeagueConfig): Promise<LeagueData> {
  // The site's own data (Série C): real clubs and results, sample data or not, and never a feed.
  if (league.firstParty) return firstPartyData(league);
  if (process.env.FOOTSIMU_SAMPLE_DATA === "1") return loadSample(league);

  const sources: { name: string; load: () => Promise<LeagueData> }[] = [{ name: "ESPN", load: () => keptEspn(league, undefined, leagueDataKeepSeconds()) }];
  const apiKey = process.env.FOOTBALL_DATA_API_KEY;
  if (apiKey && !league.espnOnly) sources.push({ name: "football-data.org", load: () => loadLive(league, apiKey) });

  const failures: string[] = [];
  for (const source of sources) {
    try {
      const data = await source.load();
      if (failures.length) console.warn(`${league.code}: using ${source.name} after ${failures.join("; ")}`);
      return data;
    } catch (error) {
      // A card's cache-only read that found nothing: no other source either (src/lib/cacheOnly.ts).
      if (isNotCached(error)) throw error;
      const reason = error instanceof FootballDataError || error instanceof EspnError ? `HTTP ${error.status}` : String(error);
      failures.push(`${source.name} failed (${reason})`);
    }
  }

  const summary = `${league.code}: ${failures.join("; ")}`;
  // Never publish made-up clubs: at runtime Next.js keeps serving the last good
  // page, and a failed Vercel build keeps the current deployment live.
  if (process.env.NODE_ENV === "production" && (!isBuildPhase() || process.env.VERCEL)) {
    throw new Error(`No real data for ${summary}`);
  }
  console.error(`Falling back to sample data for ${summary}`);
  return loadSample(league);
}
