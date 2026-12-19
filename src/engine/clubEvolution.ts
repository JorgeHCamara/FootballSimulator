import { firstDraw, hashSeed } from "./rng.ts";
import { TIER_FACTOR } from "./clubQuality.ts";

// Q and log-strength must stay invertible across dataset updates.
export const MIN_LEVEL = -0.6606032057974225;
export const MAX_LEVEL = 0.36529617471651865;
export const STEP = (MAX_LEVEL - MIN_LEVEL) / 40;
export const standard = (tier: number) => 48 + (tier * Math.log(TIER_FACTOR) - MIN_LEVEL) / STEP;
const limit = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
const rating = (x: number) => Math.round(limit(x, 1, 99) * 100) / 100;

export type Attributes = [overall: number, reputation: number, resources: number];

/** Reputation measures honours and tenure. Resources are an estimate, not financial data. */
export function starting(q: number, heritage: number, live = 0): Attributes {
  const overall = rating(q + live);
  const reputation = rating(heritage || 0.45 * q);
  return [overall, reputation, rating(overall + 0.28 * limit(reputation - overall, -20, 20) - 1)];
}

/** Preserve style (geometric mean), change the strength ratio only. */
export function strength(q: number, tier: number, style: number): [number, number] {
  const ratio = Math.exp((q - standard(tier)) * STEP);
  return [style * ratio, style / ratio];
}

export interface Expectation {
  position: number;
  domestic: number;
  continental?: number;
  relegation: number;
  qualification: number;
}

export const prestige = (cup: string) => cup === "Conference League" ? 0.5 :
  cup === "Europa League" || cup === "Sudamericana" ? 0.72 : 1;

/** Contention indices (not probabilities). Measure the gap to actual contenders
 * rather than mistaking the favourite in a small league for a continental giant. */
export function contention(ids: number[], q: (id: number) => number, competition?: string) {
  const best = Math.max(...ids.map(q));
  const scale = competition ? 6 / prestige(competition) : 4;
  return new Map(ids.map(id => [id, Math.exp((q(id) - best) / scale)]));
}

export function expectations(ids: number[], q: (id: number) => number, down: number, slots: number, field?: Map<number, number>) {
  const title = contention(ids, q);
  const sorted = [...ids].sort((a,b) => q(b) - q(a) || a - b);
  const zone = (index: number, sign: number, id: number) => {
    if (index <= 0 || index >= ids.length) return 0;
    const line = (q(sorted[index - 1]!) + q(sorted[index]!)) / 2;
    return 1 / (1 + Math.exp(sign * (line - q(id)) / 3));
  };
  return new Map(sorted.map((id, i) => [id, {
    position: i + 1, domestic: title.get(id)!, continental: field?.get(id),
    relegation: zone(ids.length - down, -1, id), qualification: zone(slots, 1, id),
  }]));
}

interface TopFlightRecord {
  years: number;
  recentRank: number;
}

/** Read completed top-flight tables in chronological order. A season away
 * halves the credit from earlier spells. Recent results use a five-year
 * window and relative places so divisions of different sizes compare. */
export function topFlightHistory<T>(history: readonly T[], table: (year: T) => readonly (readonly [number, ...unknown[]])[] | undefined) {
  const recent = history.slice(-12);
  const window = Math.min(5, recent.length);
  const records = new Map<number, TopFlightRecord>();
  for (const [year, season] of recent.entries()) {
    const rows = table(season) ?? [];
    const present = new Set<number>();
    rows.forEach(([id], index) => {
      // Start missing seasons at last place, including before first promotion.
      const record = records.get(id) ?? { years: 0, recentRank: 1 };
      record.years++;
      if (year >= recent.length - window) record.recentRank -= (1 - index / Math.max(1, rows.length - 1)) / window;
      records.set(id, record);
      present.add(id);
    });
    for (const [id, record] of records) {
      if (!present.has(id)) record.years /= 2;
    }
  }
  return records;
}

export interface SeasonEvidence {
  history?: TopFlightRecord;
  tier: number;
  teams: number;
  place: number;
  expected: Expectation;
  champion: boolean;
  lower: boolean;
  relegated?: boolean;
  /** Prior Série A wins in the last four completed seasons. */
  recentTitles?: number;
  poorYears?: number;
  continental?: { name: string; round: number }; // 1 won, 2 finalist, 4 semi, ...
}

/** Derived from the last two completed seasons. Never another persisted rating. */
export function momentum(changes: number[]) {
  return limit(((changes.at(-1) ?? 0) + 0.5 * (changes.at(-2) ?? 0)) / 5, -1, 1);
}

/** A title can build a new history in any top flight. A podium finish
 * earns less credit and closes the gap more slowly at high prestige. */
function nextReputation(rep: number, season: SeasonEvidence, trend: number, base: number, rank: number, run: number) {
  const { lower, champion, tier, place, expected } = season;
  const domestic = lower
    ? 0.48 * (champion ? 99 - tier : base + 26 - 53 * rank)
    : champion ? 99 : base + 26 * Math.exp(-3 * rank) - 53 * rank;
  const target = Math.max(domestic, 99 * run);

  // Use current prestige, so no trophy counter or save migration is required.
  const podium = 0.135 * (1 - 0.6 * limit((rep - 65) / 15, 0, 1));
  const gain = run === 1 ? 0.145
    : champion ? 0.145 / (1 + (lower ? 0 : 0.06 * tier))
    : place <= 3 ? podium : run ? 0.035 : 0.0175;

  // An isolated setback costs less than a sustained decline.
  const poor = Math.min(4, season.poorYears ?? 0);
  const decline = Math.max(0, -trend);
  const erosion = lower
    ? 0.023 + 0.011 * poor + 0.006 * decline
    : 0.012 + 0.007 * poor + 0.004 * decline;
  const change = (target - rep) * (target > rep ? gain : erosion);
  const surprise = 4 * run * (1 - (expected.continental ?? 0));
  const bonus = surprise * (1 - 0.5 * limit((rep - 85) / 14, 0, 1));
  return rating(rep + limit(change + bonus, -2.6, 5 + 4 * run));
}

/** One update per completed league table. Targets follow current competition
 * evidence. Recent league titles can reduce the marginal domestic reward. */
export function evolve([q, rep, cash]: Attributes, season: SeasonEvidence, trend = 0): Attributes {
  const { tier, teams, place, expected, lower, champion, continental } = season;
  const base = standard(tier);
  const rank = (place - 1) / Math.max(1, teams - 1);
  const surprise = (expected.position - place) / Math.max(1, teams - 1);
  // Repeated titles provide less new evidence. Even the fourth repeat
  // still earns more than second place. Continental runs keep their own target.
  const titles = season.recentTitles ?? 0;
  const prize = champion ? (lower ? 9 : 18 - 4 * titles / (1 + titles)) : 6 - 12 * rank + 10 * Math.exp(-5 * rank);
  // Routine near-misses give an established favourite less evidence than
  // the same result from an unexpected challenger.
  const routine = champion ? 0 : Math.min(1, Math.max(0, prize / 6)) * 2 * expected.domestic;
  const target = base + (lower ? Math.min(8, prize * 0.65) : prize - routine);
  // Only a deep run adds evidence. A missing tournament is neutral.
  const run = continental ? Math.max(0, 1 - Math.log2(continental.round) / 4) * prestige(continental.name) : 0;
  const international = run * Math.max(0, 98 - target);
  const performance = target + international;
  const confidence = lower ? 0.55 : champion || place <= 3 || rank >= 0.75 || run ? 1 : 0.48;
  const sporting = (performance < q ? 0.145 : 0.255) * (performance - q) + 0.025 * (cash - q) + 0.65 * surprise;
  const budget = 0.2 * (performance - cash) + 0.012 * (rep - cash);
  const standing = nextReputation(rep, season, trend, base, rank, run);
  // Long spells support recruitment and commercial growth up to a modest
  // league-relative level. Regular relegation battles carry less evidence.
  const history = season.history;
  let support = 0;
  let visibility = 0;
  if (history && !lower && !season.relegated) {
    const tenure = limit((history.years - 3) / 9, 0, 1);
    const results = limit((0.8 - history.recentRank) / 0.22, 0, 1);
    const presence = tenure * limit(1 + surprise, 0.5, 1.25);
    support = presence * results;
    // Staying up builds recognition even when narrow escapes provide
    // little evidence for recruitment. Only persistent last place earns none.
    visibility = presence * Math.sqrt(limit((1 - history.recentRank) / 0.42, 0, 1));
  }
  // In stronger leagues, tenure alone should not fund a squad close to
  // European qualification. Sporting results can still exceed both targets.
  const level = Math.min(base + 5, 74);
  const investment = support * limit((level + 2 - cash - budget) * 0.38, 0, 3);
  const recruitment = support * limit((level - q - confidence * sporting) * 0.24, 0, 1.5);
  const recognition = visibility * limit((base - 2 - standing) * 0.18, 0, 3);
  return [
    rating(q + limit(confidence * sporting + recruitment, -3, 5)),
    rating(Math.min(standing + recognition, rep + 5 + 4 * run)),
    rating(cash + limit(budget + investment, -2, 4)),
  ];
}

/** Annual evidence available in both games, including old archived tables. */
export function poorSeasons(history: ReadonlyArray<{ ids: number[]; lower: boolean }>) {
  const count = new Map<number, number>();
  for (const { ids, lower } of history) {
    ids.forEach((id, index) => {
      if (index >= ids.length * (lower ? 0.25 : 0.7))
        count.set(id, 1 + (count.get(id) ?? 0));
    });
  }
  return count;
}

/** Keep a club's identity but let its tempo change independently of quality.
 * Interpolate between three-year tactical targets on a separate random stream.
 * Computing directly from the year makes reloads and skipped seasons stable. */
export function seasonStyle(identity: number, seed: number, club: number, seasons: number) {
  if (seasons <= 0) return identity;
  const cycle = Math.floor(seasons / 3);
  const progress = (seasons % 3) / 3;
  const target = (period: number) => (2 * firstDraw(hashSeed(seed, "style", club, period)) - 1) * 0.065;
  const tempo = (1 - progress) * target(cycle) + progress * target(cycle + 1);
  const change = 0.9 * (1 - Math.exp(-seasons / 3));
  return Math.exp((1 - change) * Math.log(identity) + change * tempo);
}

/** Evolving clubs already carry performance between seasons. */
export const EVOLVING_NOISE = 0.06;

const squadTurnover = (completed: number) => limit((completed - 2) / 4, 0, 1);

/** The opening ratings already include the original squad. As it turns
 * over, depth depends on the quality and backing the club has retained. */
export function leagueDepth(overall: number, reputation: number, resources: number, seasons: number, league?: string) {
  const turnover = squadTurnover(seasons);
  const backing = limit((reputation - 85) / 12, 0, 1);
  const depth = turnover * backing * limit((Math.min(overall, resources) - 80) / 6, 0, 1);
  if (league === "BSA") {
    // Translate the upper end of the strength scale into smaller domestic
    // advantages. Keep the full scale for the relegation fight and cups.
    const excess = 0.4 * Math.max(0, overall - 74) + 0.3 * Math.max(0, overall - 80);
    return { edge: 0.04 * depth - STEP * excess, noise: EVOLVING_NOISE * (1 - 0.25 * backing) };
  }
  const noise = EVOLVING_NOISE * (1 - 0.5 * depth);
  if (league === "BL1") {
    // Current quality and resources can support rotation before reputation
    // catches up. Use the stronger source of depth without stacking bonuses.
    const funded = limit((Math.min(overall, resources + 2) - 73) / 7, 0, 1);
    const rotation = Math.max(depth, turnover * 0.3 * funded);
    // Keep the full benefit for elite squads, even above 89 Overall.
    return { edge: 0.18 * rotation, noise };
  }
  // The best starting elevens gain less from rotation. Above 89, keep
  // more than half of the strength gain per OVR even at maximum depth.
  return { edge: depth * limit(0.18 - (overall - 89) * 0.01, 0, 0.18), noise };
}

/** Domestic top-flight matches and projections only. Scale the combined
 * advantage once, before temporary form. Cups keep their existing depth. */
export function topFlightForm(overall: number, reputation: number, resources: number, completed: number, league: string, tier: number) {
  const depth = leagueDepth(overall, reputation, resources, completed, league);
  // Brazil already narrows the gap. Germany retains more of its rotation benefit.
  if (league === "BSA") return depth;
  const weight = squadTurnover(completed) * (league === "BL1" ? 0.5 : 1);
  const excess = Math.max(0, (overall - standard(tier) - 9) * STEP + depth.edge);
  return {
    edge: depth.edge - weight * 0.35 * excess,
    // Preserve the relative stability of deep squads as seasonal variation rises.
    noise: depth.noise * (1 + weight * (0.085 / EVOLVING_NOISE - 1)),
  };
}

/** Compare the strongest two squads in this season's actual field, before
 * temporary form. Only an isolated leader can have a gap above six points. */
export function topFlightForms(ids: readonly number[], attributes: (id: number) => readonly [...Attributes, ...unknown[]] | undefined,
  completed: number, league: string, tier: number) {
  const forms = new Map<number, ReturnType<typeof topFlightForm>>();
  let leader: number | undefined;
  let best = -Infinity, second = -Infinity;
  for (const id of ids) {
    const squad = attributes(id);
    if (!squad) continue;
    const [overall, reputation, resources] = squad;
    const form = topFlightForm(overall, reputation, resources, completed, league, tier);
    forms.set(id, form);
    const effective = overall + form.edge / STEP;
    if (effective > best) {
      second = best;
      best = effective;
      leader = id;
    } else {
      second = Math.max(second, effective);
    }
  }
  // A partial legacy roster cannot reliably identify the closest rival.
  if (league !== "BSA" && leader !== undefined && forms.size === ids.length && ids.length > 1) {
    const excess = Math.max(0, best - second - 6);
    forms.get(leader)!.edge -= 0.25 * squadTurnover(completed) * excess * STEP;
  }
  return forms;
}

/** Squad depth absorbs part of an isolated setback. Losses are never
 * reversed, and the buffer disappears after repeated poor seasons. */
export function supportedOverall(q: number, next: number, reputation: number, resources: number, poorYears: number) {
  if (next >= q || poorYears >= 2) return next;
  const support = Math.max(0, Math.min(1, (Math.min(reputation, resources) - 70) / 18));
  const retained = (q - next) * 0.6 * support * (1 - poorYears / 2);
  return Math.round((next + retained) * 100) / 100;
}

export interface Offseason {
  league: string;
  seed: number;
  club: number;
  years: number;
  preseason?: number;
}

/** One off-season draw after a disappointing finish. In England only the
 * first summer after a severe opening form penalty qualifies. In Brazil
 * successive bad finishes weaken the response as resources are depleted. */
function rebuild({ league, seed, club, years, preseason }: Offseason,
  [q, reputation, resources]: Attributes, next: number, season: SeasonEvidence) {
  if (next > q || resources <= q || season.place <= season.expected.position) return next;
  const poor = season.poorYears ?? 0;
  const brazil = league === "BSA";
  if (brazil) {
    if (poor >= 2 || season.place <= season.teams * 0.7) return next;
  } else if (league !== "PL" || years !== 0 || preseason === undefined || preseason - q < 1.5 ||
      reputation < 95 || resources < 78 || season.place <= season.teams / 2) return next;

  const backing = limit((reputation - 70) / 25, 0, 1) * limit((resources - q) / 4, 0, 1);
  const chance = (brazil ? 0.35 : 0.7) * backing * (1 - poor / 2);
  if (firstDraw(hashSeed(seed, "rebuild", club, years)) >= chance) return next;
  return rating(next + Math.min(brazil ? 1.5 : 3, (resources - next) * 0.65));
}

/** Apply the same survival conditions and recruitment rules in both modes. */
export function developClub(current: Attributes, evidence: SeasonEvidence, trend: number, summer: Offseason) {
  const values = evolve(current, evidence, trend);
  if (!evidence.lower && !evidence.relegated) {
    const [q, rep, resources] = current;
    const cushioned = supportedOverall(q, values[0], rep, resources, evidence.poorYears ?? 0);
    values[0] = rebuild(summer, current, cushioned, evidence);
  }
  return values;
}
