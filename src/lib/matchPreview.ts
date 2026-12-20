import { isStoredKey } from "./seasonFiles.ts";
import { readStoredSeason } from "./seasonStore.ts";
// The file itself (".js"): these modules also run outside Next (scripts, tests), whose Node needs the extension.
import { unstable_cache } from "next/cache.js";
import { cache } from "react";
import { getLeagueBySlug, type LeagueConfig, type ZoneKind } from "../config/leagues.ts";
import { leagueTimeZone } from "../config/timezones.ts";
import { expectedGoals, expectedGoalsNeutral, likelyScores, outcomeProbabilities, scoreMatrix, MAX_SCORE, type ExpectedGoals, type OutcomeProbabilities } from "../engine/match.ts";
import type { LeagueModel } from "../engine/ratings.ts";
import type { Fixture, Score, TeamId } from "../engine/types.ts";
import { dataAsOf, outlookSetup, type ClubChances, type ClubOutlook, type HeadlineKind, type LeagueOutlook, type ResultScenarios } from "./clubOutlook.ts";
import { sharedLeagueOutlook } from "./sharedOutlook.ts";
import { hasClubPages } from "./clubs.ts";
import { getLeagueData, getPastSeasonData, noDataCache, type LeagueData } from "./leagueData.ts";
import { findMatch, INDEX_NEXT_DAYS, slugDate, type MatchRef } from "./matches.ts";
import { SAFETY_NET_SECONDS, safetyNetSeconds } from "./costChoices.ts";
import { keyedByParts } from "./dataCacheKey.ts";
import { countRead } from "./requestScope.ts";
import { untracked } from "./untrackedRead.ts";

/** Where a game stands when its page is rendered. */
export type MatchState = "upcoming" | "live" | "played" | "off";

export interface LoadedMatch {
  league: LeagueConfig;
  /** The season the game belongs to (last season's, for an old address after the new one has started). */
  data: LeagueData;
  /** The current season: club pages exist only for its clubs. */
  current: LeagueData;
  match: MatchRef;
  /** "2026/27", or a season of several tournaments by its year. */
  season: string;
  state: MatchState;
  /** The final score, once the game is over. */
  result: Score | null;
  /** The model as it stood at kick-off (no later results): the pre-match prediction. */
  model: LeagueModel;
  xg: ExpectedGoals;
  odds: OutcomeProbabilities;
  /** The five likeliest scores, likeliest first. */
  scores: (Score & { p: number })[];
  /** The season's outlook (positions, form) and each club's in it. */
  outlook: LeagueOutlook | null;
  homeClub?: ClubOutlook;
  awayClub?: ClubOutlook;
  venue?: string;
  timeZone: string;
}

const HOUR = 3_600_000;
/** Match-day window around kick-off. */
const MATCH_DAY_BEFORE = 6 * HOUR;
const MATCH_DAY_AFTER = 12 * HOUR;

/** Is it match day for a game (by its kick-off)? */
export const isMatchDay = (kickoff: string, now = Date.now()) => {
  const time = Date.parse(kickoff);
  return now >= time - MATCH_DAY_BEFORE && now <= time + MATCH_DAY_AFTER;
};

/**
 * With choice A (src/lib/costChoices.ts: a 24-hour safety net), a game due
 * within that long, or under way, keeps its page no longer than until match
 * day: match day starts six hours before kick-off, and a page kept 24 hours
 * from the day before would miss it (the live score, the final one). A tiny
 * entry, read only then: before match day it lasts exactly until it starts
 * (one rebuild, #219; it was six hours at a time), once it's under way six
 * hours. Without choice A every page already follows six hours, and nothing
 * is read.
 */
export async function matchDayClock(code: string, kickoff: string, now = Date.now(), net = safetyNetSeconds()): Promise<boolean> {
  const clock = matchDayClockEntry(code, kickoff, now, net);
  if (!clock) return false;
  try {
    countRead(clock.key[0]!);
    await unstable_cache(keyedByParts(async () => code), clock.key, { revalidate: clock.seconds })();
  } catch (error) {
    if (!noDataCache(error)) throw error;
  }
  return true;
}

/** The entry matchDayClock reads (its key and lifetime in seconds), or undefined when the page needs none: pure, for its tests. */
export function matchDayClockEntry(code: string, kickoff: string, now = Date.now(), net = safetyNetSeconds()): { key: string[]; seconds: number } | undefined {
  if (net <= SAFETY_NET_SECONDS) return undefined;
  const time = Date.parse(kickoff);
  if (time - MATCH_DAY_BEFORE - net * 1000 > now || now > time + MATCH_DAY_AFTER) return undefined;
  const untilMatchDay = time - MATCH_DAY_BEFORE - now;
  // Before match day: exactly until it starts (#219), not six hours at a time (a game due tomorrow rebuilt its page up
  // to three times before then, each a write); under way: the six hours, as before.
  return untilMatchDay > 0 ? { key: ["match-day-start", code, kickoff], seconds: Math.max(60, Math.ceil(untilMatchDay / 1000)) } : { key: ["match-day-clock", code], seconds: SAFETY_NET_SECONDS };
}

const DAY = 86_400_000;

/**
 * A game's address date is its local day at noon UTC (slugDate), and its kick-off falls anywhere in that local day:
 * up to 26 hours before that noon (a league at UTC+14) and 24 after (UTC-12). A game whose address is further ahead
 * than the window plus this slack is certainly more than INDEX_NEXT_DAYS from now (a game in the last day or so
 * before the window is treated as inside it: a tagged page only costs a rebuild, never a stale one).
 */
const ADDRESS_SLACK = 26 * HOUR;

/**
 * Is a game's page far enough ahead (by its address, known before any data is read) to be left out of the league's
 * tags (#222)? A game more than INDEX_NEXT_DAYS ahead shows a templated preview that only moves with the league's
 * data when a club's form or a rival's result nudges its odds: not worth a rebuild (an ISR write per page, per
 * language) each time the refresh job expires `league:CODE` for a result elsewhere. Such a page reads the league's
 * data untracked (no tags, no clock from it) and follows its own clock instead (farClock): it is rebuilt at most
 * once a safety net, and exactly when its game enters the window. A game inside the window (and a live or played one)
 * is never far: it keeps every tag and updates the moment the job expires them.
 */
export const farFuture = (slug: string, now = Date.now()) => {
  const date = slugDate(slug);
  return Number.isFinite(date) && date - now > INDEX_NEXT_DAYS * DAY + ADDRESS_SLACK;
};

/**
 * The clock of a far-future page (its only one, since its data is read untracked): its game's entry into the window
 * when that is sooner than the safety net (so the page is rebuilt, tagged, as the game becomes one a visitor may be
 * after this week), else the safety net, shared with the other pages' page-clock. Pure, for its tests.
 */
export function farClockEntry(code: string, kickoff: string, now = Date.now(), net = safetyNetSeconds()): { key: string[]; seconds: number } {
  const untilWindow = Date.parse(kickoff) - INDEX_NEXT_DAYS * DAY - now;
  if (untilWindow > 0 && untilWindow < net * 1000) return { key: ["match-window-start", code, kickoff], seconds: Math.max(60, Math.ceil(untilWindow / 1000)) };
  return { key: ["page-clock", code], seconds: net };
}

async function farClock(code: string, kickoff: string): Promise<void> {
  const clock = farClockEntry(code, kickoff);
  try {
    countRead(clock.key[0]!);
    await unstable_cache(keyedByParts(async () => code), clock.key, { revalidate: clock.seconds })();
  } catch (error) {
    if (!noDataCache(error)) throw error;
  }
}

export const seasonLabel = (data: LeagueData) => (data.tournaments ? (data.season.split(" ").at(-1) ?? data.season) : data.season);

const preMatchModels = new Map<string, LeagueModel>();

/**
 * The model at kick-off: built only from games played before it, so a played
 * game keeps the prediction it had. `current`: the league's model now (the
 * outlook's), which it is when no game has been played since.
 */
export function preMatchModel(league: LeagueConfig, data: LeagueData, fixture: Fixture, current: LeagueModel | null): LeagueModel | null {
  const later = [...data.fixtures, ...(data.tournaments ?? []).flatMap((t) => t.fixtures)].some((f) => f.result && f.utcDate >= fixture.utcDate);
  if (!later && current) return current;
  const key = `${league.code}:${data.seasonKey}:${fixture.id}:${fixture.utcDate}`;
  const hit = preMatchModels.get(key);
  if (hit) return hit;
  const model = outlookSetup(league, dataAsOf(data, fixture.utcDate))?.model ?? null;
  if (model) {
    if (preMatchModels.size > 2000) preMatchModels.delete(preMatchModels.keys().next().value!);
    preMatchModels.set(key, model);
  }
  return model;
}

/** A game found by its address, and where it stands: the cheap part of loadMatch (no simulation). */
export type FoundMatch = Pick<LoadedMatch, "league" | "data" | "current" | "match" | "state" | "result">;

/**
 * The game an address names, with its published state:
 * `moved` for a game since moved to another day (a redirect), undefined for
 * no such game (a 404). Shared within a request.
 */
export const locateMatch = cache((leagueSlug: string, slug: string): Promise<FoundMatch | { moved: string } | undefined> => locate(leagueSlug, slug));

/**
 * The same for a match page (loadMatch): a far-future game (farFuture) is read untracked and gets its own clock. Decided
 * once per request: the page's reads, its clock and its outlook all go by this answer. (The impact route reads the game
 * with locateMatch, as it always did: it keeps its own lifetime.)
 */
const locateForPage = cache(async (leagueSlug: string, slug: string): Promise<(FoundMatch & { far: boolean }) | { moved: string } | undefined> => {
  const far = farFuture(slug);
  const found = await (far ? untracked(() => locate(leagueSlug, slug)) : locate(leagueSlug, slug));
  if (!found || "moved" in found) return found;
  // A far-future page's own clock (its reads left it none, see farFuture).
  if (far) await farClock(found.league.code, found.match.fixture.utcDate);
  return { ...found, far };
});

async function locate(leagueSlug: string, slug: string): Promise<FoundMatch | { moved: string } | undefined> {
  const league = getLeagueBySlug(leagueSlug);
  if (!league || !hasClubPages(league)) return undefined;
  const current = await getLeagueData(league);
  let data = current;
  let found = findMatch(league, current, slug);
  // Last season's game, after the new season has replaced it.
  if (!found) {
    const first = Math.min(...current.fixtures.map((f) => Date.parse(f.utcDate)));
    if (slugDate(slug) < first && current.seasonYear !== undefined) {
      const past = await getPastSeasonData(league, current.seasonYear - 1);
      const inPast = past && findMatch(league, past, slug);
      if (inPast) {
        data = past;
        found = inPast;
      }
    }
  }
  if (!found) return undefined;
  if ("moved" in found) return { moved: found.moved.path };
  const { match } = found;
  const { fixture } = match;

  // Choice A only: a game due within a day keeps its page on six hours (see matchDayClock).
  if (!fixture.result) await matchDayClock(league.code, fixture.utcDate);

  // Status and score belong to the same validated season publication.
  const result = fixture.result;
  let state: MatchState = result ? "played" : "upcoming";
  if (!result && data.provider === "first-party" && data.seasonYear && isStoredKey(league.code + ":" + data.seasonYear)) {
    const { states } = await readStoredSeason(league, data.seasonYear);
    state = states[fixture.id] ?? state;
  }
  return { league, data, current, match, state, result };
}

/**
 * A game's page data. `moved` when the address names a game since moved to
 * another day (a redirect), undefined for no such game (a 404). Shared by the
 * page and its metadata within a request.
 */
export const loadMatch = cache(async (leagueSlug: string, slug: string): Promise<LoadedMatch | { moved: string } | undefined> => {
  const found = await locateForPage(leagueSlug, slug);
  if (!found || "moved" in found) return found;
  const { league, data, current, match, state, result, far } = found;
  const { fixture } = match;
  const outlook = await (far ? untracked(() => sharedLeagueOutlook(league, data)) : sharedLeagueOutlook(league, data));
  const model = preMatchModel(league, data, fixture, outlook?.model ?? null);
  if (!model) return undefined;
  const xg = gameXg(model, fixture);
  const rho = model.rho ?? 0;
  const homeClub = outlook?.clubs.get(fixture.homeId);
  const awayClub = outlook?.clubs.get(fixture.awayId);
  const venue = data.venues?.[fixture.id];
  return {
    league,
    data,
    current,
    match,
    season: seasonLabel(data),
    state,
    result,
    model,
    xg,
    odds: outcomeProbabilities(xg, rho),
    scores: likelyScores(xg, rho, 5),
    outlook,
    ...(homeClub ? { homeClub } : {}),
    ...(awayClub ? { awayClub } : {}),
    ...(venue ? { venue } : {}),
    timeZone: leagueTimeZone(league.code),
  };
});

/** A game's expected goals from a model (a neutral ground has no home advantage). */
export const gameXg = (model: LeagueModel, fixture: Fixture): ExpectedGoals =>
  fixture.neutral ? expectedGoalsNeutral(model, fixture.homeId, fixture.awayId) : expectedGoals(model, fixture.homeId, fixture.awayId);

/** The likeliest score of each result: what "if the home side wins" is played out with. */
export function resultScores(xg: ExpectedGoals, rho: number): ResultScenarios["scores"] {
  const matrix = scoreMatrix(xg, rho);
  const size = MAX_SCORE + 1;
  const best = (keep: (home: number, away: number) => boolean): Score => {
    let top = { home: 0, away: 0, p: -1 };
    for (let home = 0; home < size; home++) {
      for (let away = 0; away < size; away++) {
        const p = matrix[home * size + away]!;
        if (keep(home, away) && p > top.p) top = { home, away, p };
      }
    }
    return { home: top.home, away: top.away };
  };
  return { home: best((h, a) => h > a), draw: best((h, a) => h === a), away: best((h, a) => h < a) };
}


/** One line of "What this result means": a club's chance (or average place) now and after each result. */
export interface ImpactRow {
  teamId: TeamId;
  /** A season chance, or the average final place when none of them moves. */
  kind: HeadlineKind | "position";
  zone?: ZoneKind;
  /** "playoffWin": what winning the play-off is ("MLS Cup"). */
  name?: string;
  now: number;
  home: number;
  draw: number;
  away: number;
}

/** A change smaller than this (a point) doesn't count as moving a chance. */
const MOVES = 0.01;
/** Nor a change in average place smaller than this. */
const PLACE_MOVES = 0.1;

/**
 * Which of a club's chances a result moves, most moved first (at most
 * `count`): the title, the top European place, relegation… whichever are
 * still open. A club with none open (safe mid-table) gets its average place,
 * or nothing when even that doesn't move (a season already settled).
 */
export function impactRows(teamId: TeamId, now: ClubChances, after: { home?: ClubChances; draw?: ClubChances; away?: ClubChances }, count = 2): ImpactRow[] {
  const value = (c: ClubChances | undefined, kind: HeadlineKind) => c?.headline.find((h) => h.kind === kind)?.chance;
  const rows: (ImpactRow & { swing: number })[] = [];
  for (const h of now.headline) {
    const home = value(after.home, h.kind) ?? h.chance;
    const draw = value(after.draw, h.kind) ?? h.chance;
    const away = value(after.away, h.kind) ?? h.chance;
    const all = [h.chance, home, draw, away];
    const swing = Math.max(...all) - Math.min(...all);
    const settled = all.every((x) => x < MOVES) || all.every((x) => x > 1 - MOVES);
    if (swing >= MOVES && !settled) rows.push({ teamId, kind: h.kind, zone: h.zone, ...(h.name ? { name: h.name } : {}), now: h.chance, home, draw, away, swing });
  }
  rows.sort((a, b) => b.swing - a.swing);
  if (rows.length) return rows.slice(0, count).map(({ swing: _, ...row }) => row);
  const position = {
    teamId,
    kind: "position" as const,
    now: now.expectedPosition,
    home: after.home?.expectedPosition ?? now.expectedPosition,
    draw: after.draw?.expectedPosition ?? now.expectedPosition,
    away: after.away?.expectedPosition ?? now.expectedPosition,
  };
  // Nothing moves at all (a season already settled): nothing to show.
  const places = [position.now, position.home, position.draw, position.away];
  return Math.max(...places) - Math.min(...places) < PLACE_MOVES ? [] : [position];
}
