import { EVOLVING_NOISE, topFlightForms } from "../../engine/clubEvolution.ts";
import { MAX_SCORE, clampRate, sampleDixonColes, sampleNormal, samplePoisson } from "../../engine/match.ts";
import { createRng, hashSeed, type Rng } from "../../engine/rng.ts";
import type { PlayerLine } from "./progress.ts";
import * as K from "./constants.ts";
import { promotionPlaces, strengthIn, type CareerData } from "./data.ts";

/*
 * FootSimu Career's model (issue #267): the player's rating by age, his minutes at a club, and a league season with
 * his club in it. Every number is in constants.ts.
 */

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export { hashSeed } from "../../engine/rng.ts";

/** Separate from potential, the opening OVR and all fixture draws. Durability is
 * reserved for injuries, not a second penalty on development or longevity. */
export function playerTraits(seed: number) {
  const rng = createRng(hashSeed(seed, "traits"));
  const draw = () => clamp(Math.round(10.5 + sampleNormal(rng) * 4), 1, 20);
  return {
    professionalism: draw(), consistency: draw(), adaptability: draw(),
    durability: draw(), timing: draw(), longevity: draw(),
  };
}

export type PlayerTraits = ReturnType<typeof playerTraits>;

/** A stable personal trajectory, independent of the match draws and save format.
 * The steepest growth, how much potential is realised, and decline vary independently. */
export function trajectory(seed: number, position: K.Position, traits = playerTraits(seed)) {
  const rng = createRng(hashSeed(seed, "development"));
  const shift = K.PROFILES[K.PROFILE[position]].peakShift;
  // Keep the old draw order for width and fulfilment on resumed saves.
  const breakthrough = 20.5 + (traits.timing - 10.5) * 0.45 + shift * 0.65 + (rng() - 0.5);
  const width = 1.25 + 2 * rng();
  const fulfilment = 1 - 0.78 * rng() ** 12;
  const longevity = (traits.longevity - 10.5) / 9.5;
  const decline = K.DECLINE_AGE[K.PROFILE[position]] + Math.round(1.5 * longevity);
  const wear = (0.018 + 0.022 * rng() ** 2) * (1 - 0.4 * longevity);
  return { breakthrough, width, fulfilment, decline, wear };
}

export function careerTarget(path: ReturnType<typeof trajectory>, potential: number, age: number, initial = K.LEGACY_START_OVR) {
  const { breakthrough, width, fulfilment, decline, wear } = path;
  const growth = (year: number) => 1 / (1 + Math.exp((breakthrough - year) / width));
  const start = growth(K.START_AGE);
  // Early developers can reach the same milestones up to a year sooner.
  // The lead peaks at 19 and fades by 22, leaving the adult target unchanged.
  const early = clamp((K.EARLY_CAREER_END - breakthrough) / 5, 0, 1);
  const lead = early * clamp(Math.min(age - K.START_AGE, 22 - age) / 3, 0, 1);
  const progress = (growth(age + lead) - start) / (1 - start);
  // An advanced academy graduate has already made some of the early gains.
  // Let that head start fade as the player approaches their adult level.
  const base = Math.min(initial, 58);
  const headStart = initial - base;
  const fraction = fulfilment * progress;
  const fade = headStart ? clamp(1 + (potential - initial) / (2 * headStart), 1, 2.5) : 1;
  const developed = base + (potential - base) * fraction + headStart * (1 - fraction) ** fade;
  return developed * Math.exp(-wear * Math.max(0, age - decline));
}

/** The hidden potential, N(74, 7) within 58-92. */
export const drawPotential = (rng: Rng) => clamp(K.POTENTIAL_MEAN + K.POTENTIAL_SD * sampleNormal(rng), K.POTENTIAL_MIN, K.POTENTIAL_MAX);

/** Compare the player's production with the role and minutes, independent of league finish.
 * Older saves have no individual form draw, so use the recorded stats alone. */
export function seasonForm(position: K.Position, minutes: number, result: SeasonOutput): number {
  position = result.role ?? position;
  const profile = K.PROFILES[K.PROFILE[position]];
  const games = result.table[0]![1];
  const share = minutes / K.FULL_SHARE;
  const expected = games * share * (K.AVG_HOME_GOALS + K.AVG_AWAY_GOALS) / 2 * (profile.goals + profile.assists);
  const stats = result.leagueStats ?? result;
  const attack = (stats.goals + stats.assists - expected) / Math.max(3, expected);
  const sheets = games * Math.min(1, share) * K.CLEAN_SHEET_RATE;
  const defence = (stats.cleanSheets - sheets) / Math.max(3, sheets);
  const output = position === "GK" ? defence : profile.cleanSheets ? (attack + defence) / 2 : attack;
  const weight = profile.cleanSheets ? 0.7 : 0.35;
  const individual = result.performance === undefined ? output : weight * result.performance + (1 - weight) * output;
  return Math.min(1, minutes / K.STARTER) * clamp(individual, -1, 1);
}

/** Form matters most for regulars. A cameo barely moves either match rate.
 * Split the effect across attack and defence according to the player's role. */
export function playerImpact(position: K.Position, minutes: number, performance: number, squad = 70, ovr = 70) {
  const share = Math.min(1, minutes / K.FULL_SHARE);
  // Strong squads can cover an individual's bad spell. A standout relative
  // to his teammates still has more influence than a fringe player.
  const depth = clamp((squad - 70) / 18, 0, 1);
  const importance = clamp((ovr - squad) / 10, -1, 1);
  const upgrade = 0.06 * Math.max(0, importance) * clamp(1 + performance, 0, 1);
  const influence = share ** 1.5 * (upgrade + K.FORM_IMPACT * performance *
    (1 - 0.6 * depth) * (1 + 0.25 * importance));
  const attack = position === "GK" ? 0 : K.PROFILES[K.PROFILE[position]].cleanSheets ? 0.2 : position === "ST" ? 0.9 : 0.6;
  return { attack: Math.exp(influence * attack), defence: Math.exp(-influence * (1 - attack)) };
}

/** Compare per-appearance output with the position before compressing it
 * for selection. Extreme seasons should still be distinguishable. */
export function outputAboveRole(position: K.Position, stats: PlayerLine) {
  const profile = K.PROFILES[K.PROFILE[position]];
  const expected = (profile.goals + profile.assists) * (K.AVG_HOME_GOALS + K.AVG_AWAY_GOALS) / (2 * K.FULL_SHARE);
  const attack = (stats.goals + stats.assists) / stats.apps - expected;
  const defence = stats.cleanSheets / stats.apps - K.CLEAN_SHEET_RATE;
  return profile.cleanSheets ? defence + attack * 0.5 : attack;
}

/** Both league and overall production must hold up over a substantial sample. */
export function sustainedOutput(position: K.Position, season: SeasonOutput) {
  position = season.role ?? position;
  const league = season.leagueStats;
  if (!league || league.apps < 14 || season.apps < 20) return 0;
  return Math.max(0, Math.min(outputAboveRole(position, league), outputAboveRole(position, season)));
}

/** Sustained output above the role's normal rate. A couple of cameos cannot
 * earn a starting spot, and cup minutes do not inflate the league sample. */
export function breakthroughForm(position: K.Position, result: SeasonOutput): number {
  position = result.role ?? position;
  const stats = result.leagueStats ?? result;
  if (stats.apps < 8) return 0;
  const profile = K.PROFILES[K.PROFILE[position]];
  const excess = outputAboveRole(position, stats);
  const threshold = profile.cleanSheets ? 0.12 : 0.2;
  return Math.min(1, stats.apps / 16) * Math.tanh(Math.max(0, excess - threshold) * 4);
}

/** Blend the year's development with a gradual correction towards the personal curve.
 * Large gaps (including migrated saves) close more slowly. Form can move the player
 * above or below their trajectory. Only the rating scale itself has endpoints. */
export function seasonOvr(path: ReturnType<typeof trajectory>, potential: number, dev: number, age: number, input: SeasonInput, result: SeasonOutput, initial = K.LEGACY_START_OVR): number {
  const { position, minutes, ovr } = input;
  const opening = careerTarget(path, potential, age, initial);
  const growth = careerTarget(path, potential, age + 1, initial) - opening;
  const gap = opening + dev - ovr;
  const correction = 1.8 * Math.asinh(gap / 5);
  const form = seasonForm(position, minutes, result);
  // Established players get less credit for regular starts in poor form.
  // Keep the full weight for a strong season, including defensive roles.
  const role = (minutes - K.ROTATION) * (age > K.EARLY_CAREER_END && minutes < K.ROTATION ? 1 : 0.5);
  const minutesCredit = role > 0 && form < 0 ? role * developmentRate(age) : role;
  const breakout = breakthroughForm(position, result) * clamp((25 - age) / 5, 0, 1);
  // A breakout is evidence that a late development forecast was too conservative.
  const adjustment = correction < 0 ? correction * (1 - breakout) : correction;
  // Taper the youth bonus during rapid growth and for already established stars.
  const expectedGain = growth + adjustment;
  const extra = 4.5 * breakout * clamp((86 - ovr) / 10, 0, 1) / (1 + Math.max(0, expectedGain - 1) * 0.35);
  // Form already informs the long-term forecast. Only part of a hot streak
  // carries straight into ability, especially for established elite players.
  const immediate = growth < 0 ? 2.2 : 1.25 / (1 + Math.max(0, ovr - 82) * 0.08);
  let change = expectedGain + minutesCredit + immediate * form + extra;
  if (growth < 0 && change < 0) {
    // The forecast already includes accumulated wear. A player outperforming
    // it should not pay for every missed year of decline in the next season.
    const veteran = clamp((age - 30) / 5, 0, 1);
    const profile = K.PROFILES[K.PROFILE[position]];
    const expected = result.apps * (K.AVG_HOME_GOALS + K.AVG_AWAY_GOALS) / (2 * K.FULL_SHARE);
    const contributions = expected * (profile.goals + profile.assists);
    const attack = (result.goals + result.assists - contributions) / Math.max(3, contributions);
    const sheets = result.apps * K.CLEAN_SHEET_RATE;
    const defence = (result.cleanSheets - sheets) / Math.max(3, sheets);
    const output = position === "GK" ? defence : profile.cleanSheets ? (attack + defence) / 2 : attack;
    const sample = Math.min(1, result.apps / 20);
    const scorer = result.awards?.some(a => a.kind === "scorer" && a.competition === input.league);
    const evidence = Math.max(scorer ? 0.55 : -1, clamp(output, -1, 1) * sample);
    const currentForm = form + (evidence - form) * 0.6 * sample;
    const struggle = clamp(-currentForm, 0, 1);
    const pressure = 0.18 + 0.6 * struggle;
    const resilience = clamp(evidence * 1.5, 0, 1);
    const primeLoss = change * pressure * (1 - resilience);
    const veteranLoss = change * (1 - 0.45 * resilience);
    // Strong seasons can reverse a forecast loss, without stacking another
    // growth bonus on players who are already improving.
    const rebound = Math.max(0, currentForm) * (resilience + developmentRate(age));
    change = (primeLoss + rebound) * (1 - veteran) + veteranLoss * veteran;
  }
  return clamp(Math.round(ovr + change), 1, 99);
}

/** Share of the minutes at a club of level q. */
export function minutesShare(ovr: number, q: number, age: number): number {
  const m = clamp(1 / (1 + Math.exp(-(ovr - q) / K.MINUTES_SCALE)), K.MINUTES_MIN, K.MINUTES_MAX);
  return age < K.YOUTH_AGE ? m / 2 : m;
}

export type Role = "starter" | "rotation" | "bench";
export const roleOf = (m: number): Role => (m >= K.STARTER ? "starter" : m >= K.ROTATION ? "rotation" : "bench");

/** Training and the ability revealed by sustained performances taper with age. */
export function developmentRate(age: number) {
  if (age <= 20) return 1;
  if (age <= K.EARLY_CAREER_END) return 0.9;
  if (age <= 27) return 0.75;
  if (age <= 30) return 0.5;
  return age <= 33 ? 0.3 : 0.15;
}

export function develop(dev: number, minutes: number, q: number, age: number, professionalism = 10.5): number {
  const step = K.DEV_MINUTES * (minutes - K.DEV_PIVOT) + K.DEV_LEVEL * clamp((q - 60) / 30, -1, 1);
  const training = step > 0 ? 1 + (professionalism - 10.5) * 0.02 : 1;
  const room = step > 0 ? 1 - Math.max(0, dev) / K.DEV_MAX : 1;
  return clamp(dev + step * training * developmentRate(age) * room, K.DEV_MIN, K.DEV_MAX);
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
  consistency?: number;
  adaptation?: number;
  /** Personal stream from the career block, independent of the league seed. */
  playerSeed?: number;
}

export interface SeasonOutput {
  /** When the coach used a different position for this season. */
  role?: K.Position;
  awards?: import("./competitions.ts").Award[];
  leagueStats?: import("./progress.ts").PlayerLine;
  /** Individual form before the league is played. */
  performance?: number;
  /** The final table, first to last. */
  table: TableRow[];
  /** The club's place (1-based). */
  place: number;
  apps: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  /** The club finished first. */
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

/** Circle rotation. Alternate the home side by distance from the rotating
 * centre, with the fixed club alternating separately. Odd fields have a bye. */
export function seasonGames(ids: number[], games: number): [number, number, number][] {
  const odd = ids.length % 2;
  const rounds = ids.length - 1 + odd;
  const out: [number, number, number][] = [];
  let day = 0;
  function round(r: number, reverse: boolean) {
    day++;
    for (let k = odd; k <= Math.floor(rounds / 2); k++) {
      const a = ids[(r + k) % rounds]!;
      const b = ids[k ? (r - k + rounds) % rounds : rounds]!;
      const flip = (k ? k % 2 === 1 : r % 2 === 1) !== reverse;
      out.push(flip ? [b, a, day] : [a, b, day]);
    }
  }
  const leg = ids.length - 1;
  const legs = Math.floor(games / leg);
  const extra = games % leg;
  // Offset the reverse leg so venue streaks don't span the turn.
  const offset = odd ? 0 : legs % 2 === 0 && extra ? 3 : 1;
  for (let pass = 0; pass < legs; pass++) {
    const reverse = pass % 2 === 1;
    for (let r = 0; r < rounds; r++) round((r + (reverse ? offset : 0)) % rounds, reverse);
  }
  if (odd && extra === 2) {
    // Série C: complete a cycle with one home and one away game per team.
    for (let i = 0; i < ids.length; i++)
      out.push([ids[i]!, ids[(i + 1) % ids.length]!, day + (i === ids.length - 1 ? 3 : 1 + i % 2)]);
    out.sort((a, b) => a[2] - b[2]);
  } else {
    // An odd leg leaves a one-game imbalance, cancelled by the reversed
    // suffix. After complete pairs of legs use balanced rounds from round 2.
    const reverse = legs % 2 === 1;
    for (let i = 0; i < extra; i++) round(((reverse ? rounds - extra : 0) + 1 + i) % rounds, reverse);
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

/** Add the extra expected goals, or retain a fraction of the original ones.
 * A player's influence never redraws the underlying game or later fixtures. */
function adjustedGoals(goals: number, rate: number, factor: number, rng: Rng) {
  if (factor === 1) return goals;
  const target = clampRate(rate * factor);
  if (target >= rate) return Math.min(MAX_SCORE, goals + samplePoisson(target - rate, rng));
  let kept = 0;
  for (let i = 0; i < goals; i++) if (rng() < target / rate) kept++;
  return kept;
}

/** A league season with the player in it. */
export function simulateSeason(data: CareerData, input: SeasonInput, rng: Rng, matches?: MatchResult[], fixtures?: LeagueFixture[], fixturesRng: Rng = rng): SeasonOutput {
  const league = data.league.get(input.league)!;
  const ids = seasonClubs(data, league.code, input.club);
  const q = data.club.get(input.club)!.q;
  const strength = new Map<number, { attack: number; defence: number }>();
  const evolution = data.evolution;
  const forms = evolution && !league.up
    ? topFlightForms(ids, id => evolution.clubs[id], evolution.seasons, league.code, league.tier)
    : undefined;
  for (const id of ids) {
    const base = strengthIn(data, data.club.get(id)!, league.code);
    const form = data.recentForm?.get(id);
    // Apply domestic strength before the independent seasonal and fixture draws.
    const { edge, noise } = forms?.get(id) ??
      { edge: 0, noise: evolution ? EVOLVING_NOISE : form === undefined ? K.SEASON_NOISE : 0.07 };
    const logForm = edge + (form ?? 0);
    strength.set(id, {
      attack: base.attack * Math.exp(logForm + noise * sampleNormal(rng)),
      defence: base.defence * Math.exp(-logForm + noise * sampleNormal(rng)),
    });
  }
  // Always reserve two draws, including in background divisions. Neither
  // minutes nor the number of goals a player scores can move the league RNG.
  const fallbackSeed = rng() * 2 ** 32;
  const personal = createRng(input.playerSeed ?? fallbackSeed);
  const impactRng = createRng(rng() * 2 ** 32);
  // Preserve the personal draws of existing careers. The old stream had
  // two normal draws per club before form, then a tiebreak lot per club.
  if (input.playerSeed !== undefined) for (let i = 0; i < 4 * ids.length; i++) personal();
  const spread = 0.65 - ((input.consistency ?? 10.5) - 10.5) * 0.03;
  const proven = clamp((input.ovr - 78) / 12, 0, 1);
  const performance = Math.tanh(sampleNormal(personal) * spread * (1 - 0.2 * proven)
    + 0.15 * proven - (input.adaptation ?? 0));
  const profile = K.PROFILES[K.PROFILE[input.position]];
  const played = input.minutes / K.FULL_SHARE;
  const share = Math.min(1, played);
  const skill = Math.exp(K.GOALS_SKILL * (input.ovr - q));
  const chances = league.games * (K.AVG_HOME_GOALS + K.AVG_AWAY_GOALS) / 2 * played;
  const production = chances * (1 + 0.65 * performance);
  if (input.playerSeed !== undefined) for (let i = 0; i < ids.length; i++) personal();
  const scoring = samplePoisson(production * profile.goals * Math.min(K.GOALS_CAP, skill), personal);
  const creating = samplePoisson(production * profile.assists * Math.min(K.ASSISTS_CAP, skill), personal);

  // Use the same role benchmark as seasonForm. Clean sheets are a consequence
  // of the matches, so defensive roles rely more on the independent form draw.
  const expected = chances * (profile.goals + profile.assists);
  const output = (scoring + creating - expected) / Math.max(3, expected);
  const weight = input.position === "GK" ? 1 : profile.cleanSheets ? 0.85 : 0.35;
  const contribution = clamp(weight * performance + (1 - weight) * output, -1, 1);
  const impact = playerImpact(input.position, input.minutes, contribution, data.evolution?.clubs[input.club]?.[0] ?? q, input.ovr);
  const boost = Math.exp(input.boost ?? 0);
  const attack = impact.attack * boost;
  const defence = impact.defence / boost;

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
    const score = sampleDixonColes(xg, league.rho, fixturesRng);
    if (homeId === input.club || awayId === input.club) {
      score.home = adjustedGoals(score.home, xg.home, homeId === input.club ? attack : defence, impactRng);
      score.away = adjustedGoals(score.away, xg.away, awayId === input.club ? attack : defence, impactRng);
    }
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

  // Keep credited goals and assists inside the club's actual goal total.
  const goals = Math.min(clubGoals, scoring);
  const assists = Math.min(clubGoals - goals, creating);
  return {
    performance,
    table,
    place,
    apps: Math.round(league.games * input.minutes),
    goals,
    assists,
    cleanSheets: profile.cleanSheets ? Math.round(clubCleanSheets * share) : 0,
    title: place === 1,
    promoted: promotionPlaces(data, table.map(row => row[0]), league.up).includes(input.club),
    relegated: league.down > 0 && place > table.length - league.down,
  };
}
