import { clampRate, sampleDixonColes, sampleNormal, samplePoisson } from "../../engine/match.ts";
import { createRng, type Rng } from "../../engine/rng.ts";
import { doubleRoundRobin } from "../../engine/schedule.ts";
import * as K from "./constants.ts";
import { strengthIn, type CareerData } from "./data.ts";

/*
 * FootSimu Career's model (issue #267): the player's rating by age, his minutes at a club, and a league season with
 * his club in it. Every number is in constants.ts.
 */

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** FNV-1a of the parts: a season's seed from the career's, its block's and its own index. */
export function hashSeed(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const part of parts)
    for (const ch of `${part}|`) {
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  return h >>> 0;
}

/** A stable personal trajectory, independent of the match draws and save format.
 * The steepest growth, how much potential is realised, and decline vary independently. */
export function trajectory(seed: number, position: K.Position) {
  const rng = createRng(hashSeed(seed, "development"));
  const shift = K.PROFILES[K.PROFILE[position]].peakShift;
  const breakthrough = 18 + 8 * rng() ** 2 + shift * 0.65;
  const width = 1.25 + 2 * rng();
  const fulfilment = 1 - 0.78 * rng() ** 12;
  const decline = Math.max(breakthrough + 3, 26 + 10 * rng() + shift * 0.6);
  const wear = 0.012 + 0.046 * rng() ** 2;
  return { breakthrough, width, fulfilment, decline, wear };
}

export function careerTarget(path: ReturnType<typeof trajectory>, potential: number, age: number) {
  const { breakthrough, width, fulfilment, decline, wear } = path;
  const growth = (year: number) => 1 / (1 + Math.exp((breakthrough - year) / width));
  const start = growth(K.START_AGE);
  const progress = (growth(age) - start) / (1 - start);
  const developed = K.START_OVR + (potential - K.START_OVR) * fulfilment * progress;
  return developed * Math.exp(-wear * Math.max(0, age - decline));
}

/** The hidden potential, N(74, 7) within 58-92. */
export const drawPotential = (rng: Rng) => clamp(K.POTENTIAL_MEAN + K.POTENTIAL_SD * sampleNormal(rng), K.POTENTIAL_MIN, K.POTENTIAL_MAX);

/** The scouting note at 16: 1-5 stars from a noisy read of the potential. */
export const scoutStars = (potential: number, rng: Rng) => 1 + K.SCOUT_BANDS.filter((b) => potential + K.SCOUT_NOISE * sampleNormal(rng) >= b).length;

/** Compare output to a typical season in this role, scaled to the actual minutes and schedule.
 * A short cameo or a team trophy from the bench carries little weight. */
export function seasonForm(position: K.Position, minutes: number, result: SeasonOutput): number {
  const profile = K.PROFILES[K.PROFILE[position]];
  const games = result.table[0]![1];
  const share = minutes / K.FULL_SHARE;
  const expected = games * share * (K.AVG_HOME_GOALS + K.AVG_AWAY_GOALS) / 2 * (profile.goals + profile.assists);
  const attack = (result.goals + result.assists - expected) / Math.max(3, expected);
  const sheets = games * Math.min(1, share) * K.CLEAN_SHEET_RATE;
  const defence = (result.cleanSheets - sheets) / Math.max(3, sheets);
  const output = position === "GK" ? defence : profile.cleanSheets ? (attack + defence) / 2 : attack;
  const finish = 1 - 2 * (result.place - 1) / (result.table.length - 1);
  const team = result.title || result.promoted ? 1 : result.relegated ? -1 : finish / 2;
  return Math.min(1, minutes / K.STARTER) * (clamp(output, -1, 1) + team * 0.6);
}

/** Blend the year's development with a gradual correction towards the personal curve.
 * Large gaps (including migrated saves) close more slowly. Form can move the player
 * above or below their trajectory. Only the rating scale itself has endpoints. */
export function seasonOvr(path: ReturnType<typeof trajectory>, potential: number, dev: number, age: number, input: SeasonInput, result: SeasonOutput): number {
  const { position, minutes, ovr } = input;
  const opening = careerTarget(path, potential, age);
  const growth = careerTarget(path, potential, age + 1) - opening;
  const gap = opening + dev - ovr;
  const correction = 1.8 * Math.asinh(gap / 5);
  const form = seasonForm(position, minutes, result);
  const role = (minutes - K.ROTATION) * (age <= K.DEV_AGE ? 0.5 : 1);
  return clamp(Math.round(ovr + growth + correction + role + form), 1, 99);
}

/** Share of the minutes at a club of level q. */
export function minutesShare(ovr: number, q: number, age: number): number {
  const m = clamp(1 / (1 + Math.exp(-(ovr - q) / K.MINUTES_SCALE)), K.MINUTES_MIN, K.MINUTES_MAX);
  return age < K.YOUTH_AGE ? m / 2 : m;
}

export type Role = "starter" | "rotation" | "bench";
export const roleOf = (m: number): Role => (m >= K.STARTER ? "starter" : m >= K.ROTATION ? "rotation" : "bench");

/** Development after a season played at this age. */
export function develop(dev: number, minutes: number, q: number, age: number): number {
  if (age > K.DEV_AGE) return dev;
  const step = K.DEV_MINUTES * (minutes - K.DEV_PIVOT) + K.DEV_LEVEL * clamp((q - 60) / 30, -1, 1);
  return clamp(dev + step, K.DEV_MIN, K.DEV_MAX);
}

/** Market value in €. */
export function marketValue(ovr: number, age: number): number {
  const factor = K.VALUE_AGE.find(([upTo]) => age <= upTo)![1];
  return K.VALUE_BASE * Math.exp(K.VALUE_SKILL * (ovr - 50)) * factor;
}

/** A table row: club id, played, won, drawn, lost, goals for, goals against. */
export type TableRow = [id: number, p: number, w: number, d: number, l: number, gf: number, ga: number];

export type LeagueFixture = [matchday: number, home: number, away: number, homeGoals: number, awayGoals: number];

/** Transient club results for the season animation. Never part of a save. */
export type MatchResult = { opponent: number; gf: number; ga: number };

export interface SeasonInput {
  league: string;
  club: number;
  ovr: number;
  minutes: number;
  position: K.Position;
  /** Extra strength for the player's club this season (events), in log terms. */
  boost?: number;
}

export interface SeasonOutput {
  /** The final table, first to last. */
  table: TableRow[];
  /** The club's place (1-based). */
  place: number;
  apps: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  /** The club won the league and the player played enough of it. */
  title: boolean;
  promoted: boolean;
  relegated: boolean;
}

/**
 * The clubs of a league's season with the player's club in it: a club from another league (promoted, relegated, or
 * in a league it isn't in the data for) takes the place of the weakest club when it comes up and of the strongest when
 * it goes down.
 */
export function seasonClubs(data: CareerData, league: string, club: number): number[] {
  const ids = [...data.league.get(league)!.clubs];
  if (ids.includes(club)) return ids;
  const from = data.league.get(data.club.get(club)!.league)!;
  const goingUp = from.tier > data.league.get(league)!.tier;
  ids.splice(goingUp ? ids.length - 1 : 0, 1, club);
  return ids;
}

/**
 * A season's games, `games` for each club: the double round robin's rounds, again from the start when they run out. With
 * an odd number of clubs (byes) a club can end a game short.
 */
function seasonGames(ids: number[], games: number): [number, number, number][] {
  const fixtures = doubleRoundRobin(ids).sort((a, b) => a.matchday - b.matchday || a.id - b.id);
  const played = new Map(ids.map((id) => [id, 0]));
  const out: [number, number, number][] = [];
  const rounds = fixtures.at(-1)?.matchday ?? 0;
  for (let pass = 0; pass < 4 && [...played.values()].some((n) => n < games); pass++)
    for (const f of fixtures) {
      const [h, a] = [f.homeId as number, f.awayId as number];
      if (played.get(h)! >= games || played.get(a)! >= games) continue;
      out.push([h, a, f.matchday + pass * rounds]);
      played.set(h, played.get(h)! + 1);
      played.set(a, played.get(a)! + 1);
    }
  return out;
}

/** Sorts a table by the league's tiebreakers (letters, see CareerLeague), then by a draw. */
export function sortTable(rows: TableRow[], tiebreakers: string, rng: Rng): TableRow[] {
  const points = (r: TableRow) => 3 * r[2] + r[3];
  const key: Record<string, (r: TableRow) => number> = {
    p: points,
    w: (r) => r[2],
    d: (r) => r[5] - r[6],
    f: (r) => r[5],
  };
  const order = [...("p" + tiebreakers.replace(/p/g, ""))].map((k) => key[k]).filter((k) => k !== undefined);
  const lots = new Map(rows.map((r) => [r[0], rng()]));
  return [...rows].sort((a, b) => {
    for (const k of order) if (k(b) !== k(a)) return k(b) - k(a);
    return lots.get(a[0])! - lots.get(b[0])!;
  });
}

export const points = (r: TableRow) => 3 * r[2] + r[3];

/** A league season with the player in it. */
export function simulateSeason(data: CareerData, input: SeasonInput, rng: Rng, matches?: MatchResult[], fixtures?: LeagueFixture[]): SeasonOutput {
  const league = data.league.get(input.league)!;
  const ids = seasonClubs(data, league.code, input.club);
  const q = data.club.get(input.club)!.q;
  const strength = new Map<number, { attack: number; defence: number }>();
  for (const id of ids) {
    const base = strengthIn(data, data.club.get(id)!, league.code);
    strength.set(id, {
      attack: base.attack * Math.exp(K.SEASON_NOISE * sampleNormal(rng)),
      defence: base.defence * Math.exp(K.SEASON_NOISE * sampleNormal(rng)),
    });
  }
  // The player's pull on his club, in full for a starter, and any event's.
  const share = Math.min(1, input.minutes / K.FULL_SHARE);
  const pull = clamp(Math.exp(K.PULL * (input.ovr - q) * share), K.PULL_MIN, K.PULL_MAX) * Math.exp(input.boost ?? 0);
  const own = strength.get(input.club)!;
  own.attack *= pull;
  own.defence /= pull;

  const rows = new Map<number, TableRow>(ids.map((id) => [id, [id, 0, 0, 0, 0, 0, 0]]));
  let clubGoals = 0;
  let clubCleanSheets = 0;
  for (const [homeId, awayId, round] of seasonGames(ids, league.games)) {
    const h = strength.get(homeId)!;
    const a = strength.get(awayId)!;
    const xg = {
      home: clampRate(K.AVG_HOME_GOALS * h.attack * a.defence),
      away: clampRate(K.AVG_AWAY_GOALS * a.attack * h.defence),
    };
    const score = sampleDixonColes(xg, league.rho, rng);
    fixtures?.push([round, homeId, awayId, score.home, score.away]);
    for (const [id, gf, ga] of [
      [homeId, score.home, score.away],
      [awayId, score.away, score.home],
    ] as const) {
      const row = rows.get(id)!;
      row[1]++;
      row[gf > ga ? 2 : gf === ga ? 3 : 4]++;
      row[5] += gf;
      row[6] += ga;
      if (id === input.club) {
        matches?.push({ opponent: id === homeId ? awayId : homeId, gf, ga });
        clubGoals += gf;
        if (ga === 0) clubCleanSheets++;
      }
    }
  }
  const table = sortTable([...rows.values()], league.tiebreakers, rng);
  const place = table.findIndex((r) => r[0] === input.club) + 1;

  const profile = K.PROFILES[K.PROFILE[input.position]];
  const skill = input.ovr - q;
  const played = input.minutes / K.FULL_SHARE;
  const goals = samplePoisson(clubGoals * profile.goals * played * Math.min(K.GOALS_CAP, Math.exp(K.GOALS_SKILL * skill)), rng);
  const assists = samplePoisson(clubGoals * profile.assists * played * Math.min(K.ASSISTS_CAP, Math.exp(K.GOALS_SKILL * skill)), rng);
  return {
    table,
    place,
    apps: Math.round((league.games + K.CUP_GAMES) * input.minutes),
    goals,
    assists,
    cleanSheets: profile.cleanSheets ? Math.round(clubCleanSheets * share) : 0,
    title: place === 1 && input.minutes >= K.TITLE_MINUTES,
    promoted: place <= league.up,
    relegated: league.down > 0 && place > table.length - league.down,
  };
}
