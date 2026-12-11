import { continentOf } from "../config/competitions.ts";
import { CUPS, cupForSeason, type CupConfig, type CupRoundKey, type CupTieName } from "../config/cups.ts";
import { LEAGUES, type LeagueConfig } from "../config/leagues.ts";
import { fixedRoundTies, type RealCupTie } from "../engine/cup.ts";
import type { Fixture, Team, TeamId } from "../engine/types.ts";

/*
 * A club page's games in the other competitions on the site (issue #269): its country's cups, its continent's
 * competitions (Champions League, Libertadores...) and FIFA's (the Intercontinental Cup). Only real games still to
 * play, with both clubs known: a cup's real draw (no simulated one), a continental competition's own fixtures. The
 * club is found by its id, which is ESPN's in the cups, the continental competitions and a league read from ESPN; a
 * league read from football-data.org (another id for every club) or the site's own data finds none.
 */

/** Where a competition's tab goes in the club page's fixtures: its league, then its cups, the continental ones, FIFA's. */
export type CompetitionKind = "league" | "cup" | "continental" | "fifa";
export const KIND_ORDER: readonly CompetitionKind[] = ["league", "cup", "continental", "fifa"];

/** What a game's line names after its competition: a tie's name (Challenger Cup), a cup round, a matchday. */
export type GameStage = { tie: CupTieName } | { round: CupRoundKey } | { matchday: number };

export interface CompetitionGame {
  /** The competition: its code, name (as the menus show it, in every language) and kind. */
  code: string;
  name: string;
  kind: CompetitionKind;
  fixture: Fixture;
  /** The club listed first (the home side; on neutral ground, the first named). */
  home: boolean;
  opponent: Team;
  stage?: GameStage;
  /** Its ground, when the feed or the round names it. */
  venue?: string;
  /** Played at a neutral ground (the club named first is the home side only on paper). */
  neutral?: boolean;
}

/** A game still to play, as far as the page can tell: no result, and not kicked off more than three hours ago. */
const STARTED_GRACE_MS = 3 * 3600_000;
const toCome = (f: Fixture, now: number) => !f.result && Date.parse(f.utcDate) > now - STARTED_GRACE_MS;

const kindOf = (country: string): CompetitionKind => (continentOf(country) === "World" ? "fifa" : "cup");

/**
 * The competitions a club of this league can be in, besides the league: its country's cups, its continent's
 * continental competitions and FIFA's, in the config's order within each kind.
 */
export function otherCompetitions(league: Pick<LeagueConfig, "country">): { cups: CupConfig[]; continental: LeagueConfig[] } {
  const continent = continentOf(league.country);
  const cups = CUPS.filter((c) => c.country === league.country || continentOf(c.country) === "World");
  const continental = LEAGUES.filter((l) => l.continental && continentOf(l.country) === continent);
  return { cups: [...cups.filter((c) => kindOf(c.country) === "cup"), ...cups.filter((c) => kindOf(c.country) === "fifa")], continental };
}

/** A cup tie's stage: its fixed tie's name (one tie in the round, or the one naming either club), else the round. */
function cupStage(cup: CupConfig, year: number | undefined, tie: RealCupTie): GameStage {
  const round = (year === undefined ? cup : cupForSeason(cup, year)).rounds.find((r) => r.key === tie.round);
  const fixed = round?.fixedTies;
  const named =
    fixed?.length === 1
      ? fixed[0]
      : fixed?.find((f) => [f.home, f.away].some((side) => "club" in side && (side.club === tie.homeId || side.club === tie.awayId)));
  return named?.name ? { tie: named.name } : { round: tie.round };
}

/** A cup's draw as cupGames reads it: getCupDraw's (its ties, clubs, grounds and fixed rounds' games still "TBD"). */
export interface ClubCupDraw {
  year?: number;
  teams: readonly Team[];
  real: readonly RealCupTie[];
  venues?: Readonly<Record<number, string>>;
  open?: Readonly<Partial<Record<CupRoundKey, readonly { id: number; utcDate: string; clubs: readonly TeamId[] }[]>>>;
}

/** A real tie's winner from its legs' final scores (goals over every leg, then the shoot-out), or null until it's settled. */
function realWinner(tie: RealCupTie): TeamId | null {
  let home = 0;
  let away = 0;
  for (const leg of tie.legs) {
    if (!leg.result) return null;
    const homeAtHome = leg.homeId === tie.homeId;
    home += homeAtHome ? leg.result.home : leg.result.away;
    away += homeAtHome ? leg.result.away : leg.result.home;
  }
  if (!tie.legs.length) return null;
  if (home !== away) return home > away ? tie.homeId : tie.awayId;
  const pens = tie.legs.at(-1)!.penalties;
  if (!pens || pens.home === pens.away) return null;
  const last = tie.legs.at(-1)!;
  const lastHomeWon = pens.home > pens.away;
  return (last.homeId === tie.homeId) === lastHomeWon ? tie.homeId : tie.awayId;
}

/**
 * The fixed ties (CupRoundConfig.fixedTies) the feed still lists with a "TBD" side although real results have decided
 * both its clubs (#273: the Challenger Cup, Palmeiras v Mamelodi Sundowns, after the Derby of the Americas and the AAP
 * Cup): each as the feed's own scheduled game (its id, kick-off and ground) with the two clubs those results name.
 * Nothing simulated: a side still to be decided by a game not yet played (the final's, until the Challenger Cup is
 * over) leaves its tie out.
 */
function decidedFixedTies(cup: CupConfig, draw: ClubCupDraw): { ties: RealCupTie[]; unplaced: [TeamId, TeamId][] } {
  const rounds = (draw.year === undefined ? cup : cupForSeason(cup, draw.year)).rounds;
  const out: RealCupTie[] = [];
  const unplaced: [TeamId, TeamId][] = [];
  let winners: (TeamId | null)[] = [];
  for (const round of rounds) {
    if (!round.fixedTies) {
      winners = [];
      continue;
    }
    const slots = fixedRoundTies(
      round,
      draw.real.filter((t) => t.round === round.key),
      winners,
    );
    const open = [...(draw.open?.[round.key] ?? [])];
    for (const [i, slot] of slots.entries()) {
      if (slot.real || slot.home === null || slot.away === null) continue;
      const sides = [slot.home, slot.away];
      // The feed's game for this tie: the one naming one of its clubs, else one naming none (both sides "TBD").
      const g = open.findIndex((game) => game.clubs.length > 0 && game.clubs.every((id) => sides.includes(id)));
      const at = g >= 0 ? g : open.findIndex((game) => game.clubs.length === 0 && slots.length === 1);
      if (at < 0) {
        unplaced.push([slot.home, slot.away]);
        continue;
      }
      const game = open.splice(at, 1)[0]!;
      const leg: Fixture = { id: game.id, matchday: i + 1, utcDate: game.utcDate, homeId: slot.home, awayId: slot.away, result: null };
      out.push({ round: round.key, homeId: slot.home, awayId: slot.away, legs: [leg] });
    }
    winners = slots.map((slot) => (slot.real ? realWinner(slot.real) : null));
  }
  return { ties: out, unplaced };
}

/**
 * Is one of the club's fixed ties decided by real results but not yet placed (the draw kept lists neither its game nor
 * a "TBD" one for it: a draw kept before #273, or before the feed listed the game)? Its page then comes back sooner
 * (clubOtherGames) instead of waiting a day for the next draw.
 */
export const awaitsFixedTie = (clubId: TeamId, cup: CupConfig, draw: ClubCupDraw): boolean =>
  decidedFixedTies(cup, draw).unplaced.some((sides) => sides.includes(clubId));

/** How long after its kick-off a club's game without a result still says its kept copy is behind (keptCopyBehind). */
const BEHIND_WINDOW_MS = 2 * 86_400_000;

/**
 * Is the kept copy of a competition behind the clock for this club (#275)? One of the club's own games in it kicked off
 * more than three hours ago (STARTED_GRACE_MS: it's over) and has no result yet. Its page can't tell what comes next
 * from it: a fixed tie the game decides (Palmeiras's Challenger Cup, after the Derby of the Americas) can't be placed.
 * Only a game of the last two days counts, so one postponed for good doesn't keep the page coming back every hour
 * for long (at most 48 hourly rebuilds of its pages).
 */
export const keptCopyBehind = (clubId: TeamId, fixtures: readonly Fixture[], now = Date.now()): boolean =>
  fixtures.some((f) => {
    if (f.result || (f.homeId !== clubId && f.awayId !== clubId)) return false;
    const kickoff = Date.parse(f.utcDate);
    return kickoff <= now - STARTED_GRACE_MS && kickoff > now - BEHIND_WINDOW_MS;
  });

/** The club's games still to play in a cup's real draw (the draw as kept: its ties, clubs and grounds). */
export function cupGames(clubId: TeamId, cup: CupConfig, draw: ClubCupDraw, now = Date.now()): CompetitionGame[] {
  const teams = new Map(draw.teams.map((t) => [t.id, t]));
  const kind = kindOf(cup.country);
  return [...draw.real, ...decidedFixedTies(cup, draw).ties].flatMap((tie) => {
    if (tie.homeId !== clubId && tie.awayId !== clubId) return [];
    const stage = cupStage(cup, draw.year, tie);
    const round = (draw.year === undefined ? cup : cupForSeason(cup, draw.year)).rounds.find((r) => r.key === tie.round);
    return tie.legs.flatMap((fixture) => {
      if (!toCome(fixture, now) || (fixture.homeId !== clubId && fixture.awayId !== clubId)) return [];
      const home = fixture.homeId === clubId;
      const opponent = teams.get(home ? fixture.awayId : fixture.homeId);
      if (!opponent) return [];
      // A round played at one ground the config names (the Intercontinental Cup's) keeps the site's spelling of it.
      const venue = round?.venue ?? draw.venues?.[fixture.id];
      const neutral = Boolean(fixture.neutral || round?.neutral || round?.venue);
      return [{ code: cup.code, name: cup.name, kind, fixture, home, opponent, stage, ...(venue ? { venue } : {}), ...(neutral ? { neutral } : {}) }];
    });
  });
}

/** The club's games still to play in a continental competition's own fixtures (its league phase or groups, and its knockout games). */
export function continentalGames(
  clubId: TeamId,
  league: Pick<LeagueConfig, "code" | "name">,
  data: { teams: readonly Team[]; fixtures: readonly Fixture[]; postseason?: readonly Fixture[]; venues?: Readonly<Record<number, string>> },
  now = Date.now(),
): CompetitionGame[] {
  const teams = new Map(data.teams.map((t) => [t.id, t]));
  const knockout = new Set((data.postseason ?? []).map((f) => f.id));
  return [...data.fixtures, ...(data.postseason ?? [])].flatMap((fixture) => {
    if (!toCome(fixture, now) || (fixture.homeId !== clubId && fixture.awayId !== clubId)) return [];
    const home = fixture.homeId === clubId;
    const opponent = teams.get(home ? fixture.awayId : fixture.homeId);
    if (!opponent) return [];
    const venue = data.venues?.[fixture.id];
    return [
      {
        code: league.code,
        name: league.name,
        kind: "continental" as const,
        fixture,
        home,
        opponent,
        ...(knockout.has(fixture.id) ? {} : { stage: { matchday: fixture.matchday } }),
        ...(venue ? { venue } : {}),
        ...(fixture.neutral ? { neutral: true } : {}),
      },
    ];
  });
}

/**
 * Does a league's data number its clubs as ESPN does (as the cups and the continental competitions do)? Only then is a
 * club found in them by its id. The sample data (src/lib/sampleLeague.ts) numbers each league's clubs 1, 2, 3..., so
 * only the clubs a fixed-ties cup names (by their real ids, in their sample league too) are found, in that cup alone.
 */
export const sharesEspnIds = (data: { provider?: string; source: string }): "espn" | "sample" | undefined =>
  data.source === "sample" ? "sample" : data.provider === "espn" ? "espn" : undefined;

/**
 * A club's games in every competition, soonest first: its league's and the others' (#269), the league's first at the
 * same kick-off. Empty when it has none anywhere (the page's "No games left to play.").
 */
export function byKickoff<T extends { utcDate: string }>(league: readonly T[], other: readonly T[]): T[] {
  // Array sort is stable: at the same kick-off the league's game, listed first, stays first.
  return [...league, ...other].sort((a, b) => a.utcDate.localeCompare(b.utcDate));
}
