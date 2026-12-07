import { getCompetitionBySlug, type CompetitionConfig } from "../config/competitions.ts";
import type { CupConfig, CupRoundConfig } from "../config/cups.ts";
import type { LeagueConfig } from "../config/leagues.ts";
import { leagueTimeZone } from "../config/timezones.ts";
import { cupModelFor } from "../engine/cupModel.ts";
import { expectedGoals, expectedGoalsNeutral, MAX_SCORE, outcomeProbabilities, scoreMatrix, type ExpectedGoals, type OutcomeProbabilities } from "../engine/match.ts";
import type { LeagueModel } from "../engine/ratings.ts";
import type { Fixture, Score, Team, TeamId } from "../engine/types.ts";
import type { LeagueOutlook } from "./clubOutlook.ts";
import { hasClubPages } from "./clubs.ts";
import type { CupData } from "./cupData.ts";
import type { LeagueData } from "./leagueData.ts";
import { matchLinkRel } from "./indexPolicy.ts";
import { gameXg, preMatchModel } from "./matchPreview.ts";
import { matchPath, matchSlug } from "./matchSlug.ts";
import { packCrest } from "./packCrest.ts";
import { shownGames, wholePercents, type RoundClub, type RoundGameData } from "./roundGames.ts";

/*
 * The home page's "Next up" (src/components/HomeNextUp.tsx): the next round
 * of one competition, every game of a league's next matchday, or a cup's next
 * games (the next CUP_SHOWN by kick-off of its next round), each with its
 * home, draw and away chances from the model its match page (or its cup page)
 * uses. Worked out from data the competition's own page has read: the home
 * page reads its default competition as the hero card does, and
 * /api/next-round (src/app/api/next-round/[locale]/[slug]/route.ts) any other,
 * from the data cache only (src/lib/cacheOnly.ts). Neither runs a simulation:
 * the chances are the score model's own sums (outcomeProbabilities), as a
 * match page shows them.
 */

export { CUP_SHOWN, dayKey, groupByDay, shownGames, wholePercents, type RoundClub, type RoundGameData } from "./roundGames.ts";

/** A game of the round, compact (it travels to the browser): its clubs, kick-off, ground, chances and page. */
export interface RoundGame {
  id: number;
  kickoff: string;
  home: Team;
  away: Team;
  venue?: string;
  /** None for a competition without a season model on the server (a continental one: its page rates its clubs in the browser). */
  odds?: OutcomeProbabilities;
  /** Its match page (without the locale), or its competition's page when it has none. */
  href: string;
  /** Its match page says noindex (matchLinkRel): the link to it is nofollow. */
  nofollow?: true;
}

export interface NextRoundData {
  competition: CompetitionConfig;
  cup: boolean;
  /** A league's matchday, or a cup's round. */
  round: { matchday: number } | { cupRound: CupRoundConfig; next?: CupRoundConfig };
  timeZone: string;
  /** Every game left in the round (not yet kicked off). */
  total: number;
  /** The games shown (a cup's next CUP_SHOWN), in kick-off order. */
  games: RoundGame[];
  /** For a cup: each shown game's clubs' chance to go through (by club id). */
  advance?: Map<TeamId, number>;
}

/** A competition's time zone: a cup's is its country's top league's. */
export const competitionTimeZone = (c: CompetitionConfig) => leagueTimeZone("kind" in c ? c.feederLeagues[0]! : c.code);

/**
 * A league's next matchday: of the games not yet kicked off, those of the
 * matchday the soonest of them belongs to, skipping a lone game rescheduled
 * from an earlier round when its round has nothing else left.
 */
export function leagueNextRound(league: LeagueConfig, data: LeagueData, outlook: LeagueOutlook | null, now = Date.now()): NextRoundData | undefined {
  const teams = new Map(data.teams.map((t) => [t.id, t]));
  const upcoming = data.fixtures.filter((f) => !f.result && Date.parse(f.utcDate) > now && teams.has(f.homeId) && teams.has(f.awayId));
  if (!upcoming.length) return undefined;
  const byRound = new Map<number, Fixture[]>();
  for (const f of upcoming) byRound.set(f.matchday, [...(byRound.get(f.matchday) ?? []), f]);
  const first = (fs: Fixture[]) => fs.reduce((a, f) => (f.utcDate < a ? f.utcDate : a), fs[0]!.utcDate);
  const rounds = [...byRound.entries()].sort(([ra, a], [rb, b]) => first(a).localeCompare(first(b)) || ra - rb);
  const [matchday, fixtures] = rounds.find(([, fs]) => fs.length > 1) ?? rounds[0]!;
  const rho = outlook?.model.rho ?? 0;
  const games = fixtures.map((fixture): RoundGame => {
    const home = teams.get(fixture.homeId)!;
    const away = teams.get(fixture.awayId)!;
    const model = outlook ? (preMatchModel(league, data, fixture, outlook.model) ?? outlook.model) : null;
    const slug = hasClubPages(league) ? matchSlug(league, fixture, home, away) : undefined;
    const venue = data.venues?.[fixture.id];
    return {
      id: fixture.id,
      kickoff: fixture.utcDate,
      home,
      away,
      ...(venue ? { venue } : {}),
      ...(model ? { odds: outcomeProbabilities(gameXg(model, fixture), model.rho ?? rho) } : {}),
      href: slug ? matchPath(league, slug) : `/${league.slug}`,
      ...(slug && matchLinkRel(fixture.utcDate, now) ? { nofollow: true as const } : {}),
    };
  });
  const { shown, total } = shownGames(games, (g) => g.kickoff, false);
  return { competition: league, cup: false, round: { matchday }, timeZone: competitionTimeZone(league), total, games: shown };
}

/** The goal difference of one game (home side first) as a distribution: index d + MAX_SCORE. */
function differences(xg: ExpectedGoals, rho: number): Float64Array {
  const size = MAX_SCORE + 1;
  const matrix = scoreMatrix(xg, rho);
  const out = new Float64Array(2 * MAX_SCORE + 1);
  for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) out[i - j + MAX_SCORE]! += matrix[i * size + j]!;
  return out;
}

/**
 * The chance that a tie's first-named (home) club goes through: its legs
 * played and to come (each leg's goal difference from the score model, the
 * second leg's from the other ground), a level aggregate a coin toss (extra
 * time and penalties). Closed-form sums, no simulation.
 */
export function advanceChance(legs: readonly { xg: ExpectedGoals; homeFirst: boolean; result?: Score | null }[], rho: number): number {
  // Distribution of the aggregate difference (tie home club's goals minus the other's), offset by `shift`.
  let dist = new Map<number, number>([[0, 1]]);
  for (const leg of legs) {
    const next = new Map<number, number>();
    if (leg.result) {
      const d = leg.homeFirst ? leg.result.home - leg.result.away : leg.result.away - leg.result.home;
      for (const [k, p] of dist) next.set(k + d, (next.get(k + d) ?? 0) + p);
    } else {
      const diff = differences(leg.xg, rho);
      for (const [k, p] of dist) {
        diff.forEach((q, i) => {
          if (!q) return;
          const d = (i - MAX_SCORE) * (leg.homeFirst ? 1 : -1);
          next.set(k + d, (next.get(k + d) ?? 0) + p * q);
        });
      }
    }
    dist = next;
  }
  let win = 0;
  let level = 0;
  for (const [k, p] of dist) {
    if (k > 0) win += p;
    else if (k === 0) level += p;
  }
  return win + level / 2;
}

/**
 * A cup's next round: the round of the soonest real game not yet kicked off,
 * its games left (the next CUP_SHOWN by kick-off shown), and each shown
 * game's clubs' chance to go through. None before the draw.
 */
export function cupNextRound(cup: CupConfig, data: CupData, now = Date.now()): NextRoundData | undefined {
  const teams = new Map(data.teams.map((t) => [t.id, t]));
  const upcoming = data.real.flatMap((tie) => tie.legs.filter((f) => !f.result && Date.parse(f.utcDate) > now && teams.has(f.homeId) && teams.has(f.awayId)).map((leg) => ({ tie, leg })));
  if (!upcoming.length) return undefined;
  upcoming.sort((a, b) => a.leg.utcDate.localeCompare(b.leg.utcDate) || a.leg.id - b.leg.id);
  const key = upcoming[0]!.tie.round;
  const r = cup.rounds.findIndex((round) => round.key === key);
  const cupRound = cup.rounds[r]!;
  const inRound = upcoming.filter((u) => u.tie.round === key);
  const clubs = [...new Set(data.real.flatMap((t) => [t.homeId, t.awayId]))];
  const model: LeagueModel = cupModelFor(new Map(Object.entries(data.strengths).map(([id, s]) => [Number(id), s])), clubs, cup.outsiderTier);
  const neutralRound = Boolean(cupRound.neutral || cupRound.venue);
  const xgOf = (f: Fixture) => (neutralRound || f.neutral ? expectedGoalsNeutral(model, f.homeId, f.awayId) : expectedGoals(model, f.homeId, f.awayId));
  const { shown, total } = shownGames(inRound, (u) => u.leg.utcDate, true);
  const advance = new Map<TeamId, number>();
  const games = shown.map(({ tie, leg }): RoundGame => {
    if (!advance.has(tie.homeId)) {
      const chance = advanceChance(
        tie.legs.map((f) => ({ xg: xgOf(f), homeFirst: f.homeId === tie.homeId, result: f.result })),
        model.rho ?? 0,
      );
      advance.set(tie.homeId, chance);
      advance.set(tie.awayId, 1 - chance);
    }
    return {
      id: leg.id,
      kickoff: leg.utcDate,
      home: teams.get(leg.homeId)!,
      away: teams.get(leg.awayId)!,
      ...(cupRound.venue ? { venue: cupRound.venue } : {}),
      odds: outcomeProbabilities(xgOf(leg), model.rho ?? 0),
      href: `/${cup.slug}`,
    };
  });
  const next = cup.rounds[r + 1];
  return { competition: cup, cup: true, round: { cupRound, ...(next ? { next } : {}) }, timeZone: competitionTimeZone(cup), total, games, advance };
}

/** The competition behind a slug, if the home page's picker lists it. */
export function pickerCompetition(slug: string): CompetitionConfig | undefined {
  const found = getCompetitionBySlug(slug);
  return found ? (found.kind === "cup" ? found.cup : found.league) : undefined;
}

/* What travels to the browser (the server's render and the route's JSON). */


export const roundClub = (t: Team): RoundClub => [t.id, t.shortName || t.name, t.tla, packCrest(t.id, t.crest)];

export const roundGameData = (g: RoundGame): RoundGameData => {
  const row = [g.id, g.kickoff, roundClub(g.home), roundClub(g.away), g.venue ?? "", g.odds ? wholePercents(g.odds) : null, g.href] as const;
  return g.nofollow ? [...row, 1] : row;
};
