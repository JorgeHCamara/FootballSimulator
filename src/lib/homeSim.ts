import { simulateFixtures } from "../engine/match.ts";
import type { LeagueModel, TeamStrength } from "../engine/ratings.ts";
import type { Rng } from "../engine/rng.ts";
import type { Fixture, Score, Tiebreaker } from "../engine/types.ts";
import { unpackCrest } from "./packCrest.ts";

export { ESPN_CREST, packCrest, unpackCrest } from "./packCrest.ts";

/*
 * The home page's "Simulate rest of season" (src/components/HeroSimulator.tsx):
 * the rest of one league's season played once in the browser, with the site's
 * own engine and the same call as the league page's button (simulateFixtures
 * with likely rolls, from the season outlook's match model). The page sends
 * only what that needs, packed (SimPack, built by src/lib/homeHub.ts): each
 * club's table row and rating, and the games left as pairs of clubs. This
 * module and the engine load only when the button is pressed.
 */

/**
 * A club in the pack: [id, short name, code, crest, played, won, goal
 * difference, goals for, points, attack, defence, home factor]. The crest is
 * "" for none, "=" for ESPN's crest of that id (rebuilt here: ESPN_CREST), or
 * its address.
 */
export type SimTeam = [id: number, name: string, tla: string, crest: string, played: number, won: number, gd: number, gf: number, points: number, attack: number, defence: number, home: number];

/** The tiebreakers a table can apply from its totals alone (head-to-head needs every game, which the pack leaves out). */
export type SimTiebreak = "goalDifference" | "goalsFor" | "wins";

export interface SimPack {
  /** The model's league goal averages and Dixon–Coles rho. */
  avgHome: number;
  avgAway: number;
  rho: number;
  /** Every club, in table order now. */
  teams: SimTeam[];
  /** The games left, two characters each: the home and away clubs' places in `teams`, in base 36. */
  games: string;
  /** Indexes (in game order) of the games on a neutral ground. */
  neutral?: number[];
  /** The league's tiebreakers after points, those the totals can apply. */
  order: SimTiebreak[];
}

/** A row of the simulated final table. */
export interface SimRow {
  id: number;
  name: string;
  tla: string;
  crest?: string;
  position: number;
  played: number;
  goalDifference: number;
  points: number;
}

const SIM_TIEBREAKS: readonly SimTiebreak[] = ["goalDifference", "goalsFor", "wins"];

/** The tiebreakers a pack keeps, in the league's order. */
export const simOrder = (tiebreakers: readonly Tiebreaker[]): SimTiebreak[] => tiebreakers.filter((t): t is SimTiebreak => (SIM_TIEBREAKS as readonly string[]).includes(t));

/** The engine's model from a pack. */
export function packModel(pack: SimPack): LeagueModel {
  const strengths = new Map<number, TeamStrength>();
  const homeFactor = new Map<number, number>();
  for (const [id, , , , , , , , , attack, defence, home] of pack.teams) {
    strengths.set(id, { attack, defence });
    if (home !== 1) homeFactor.set(id, home);
  }
  return { avgHomeGoals: pack.avgHome, avgAwayGoals: pack.avgAway, rho: pack.rho, strengths, homeFactor };
}

/** The games left as the engine's fixtures (ids are their places in the pack). */
export function packFixtures(pack: SimPack): Fixture[] {
  const neutral = new Set(pack.neutral ?? []);
  const out: Fixture[] = [];
  const team = (i: number) => pack.teams[parseInt(pack.games[i]!, 36)]![0];
  for (let i = 0; i + 1 < pack.games.length; i += 2) {
    const index = i / 2;
    out.push({ id: index + 1, matchday: 0, utcDate: "", homeId: team(i), awayId: team(i + 1), result: null, ...(neutral.has(index) ? { neutral: true } : {}) });
  }
  return out;
}

/** The games as the pack carries them: two base-36 characters a game (a league of at most 36 clubs). */
export const packGames = (pairs: readonly (readonly [number, number])[]): string => pairs.map(([h, a]) => h.toString(36) + a.toString(36)).join("");


/**
 * The final table after the games left are played with these scores: each
 * club's points, goal difference and the rest added to its row now, sorted by
 * points, then the pack's tiebreakers, then the table's order now.
 */
export function finalTable(pack: SimPack, fixtures: readonly Fixture[], scores: Record<number, Score>): SimRow[] {
  const rows = pack.teams.map(([id, name, tla, crest, played, won, gd, gf, points], index) => ({ id, name, tla, crest: unpackCrest(id, crest), played, won, gd, gf, points, index }));
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const f of fixtures) {
    const s = scores[f.id];
    if (!s) continue;
    const home = byId.get(f.homeId)!;
    const away = byId.get(f.awayId)!;
    home.played++;
    away.played++;
    home.gd += s.home - s.away;
    away.gd += s.away - s.home;
    home.gf += s.home;
    away.gf += s.away;
    if (s.home > s.away) {
      home.points += 3;
      home.won++;
    } else if (s.home < s.away) {
      away.points += 3;
      away.won++;
    } else {
      home.points++;
      away.points++;
    }
  }
  const value = (r: (typeof rows)[number], t: SimTiebreak) => (t === "goalDifference" ? r.gd : t === "goalsFor" ? r.gf : r.won);
  rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    for (const t of pack.order) if (value(b, t) !== value(a, t)) return value(b, t) - value(a, t);
    return a.index - b.index;
  });
  return rows.map((r, i) => ({ id: r.id, name: r.name, tla: r.tla, ...(r.crest ? { crest: r.crest } : {}), position: i + 1, played: r.played, goalDifference: r.gd, points: r.points }));
}

/** The rest of the season played once (likely rolls, as the league page's button), and its final table. */
export function playRest(pack: SimPack, rng: Rng): SimRow[] {
  const fixtures = packFixtures(pack);
  const scores = simulateFixtures(fixtures, {}, packModel(pack), rng, { likely: true });
  return finalTable(pack, fixtures, scores);
}
