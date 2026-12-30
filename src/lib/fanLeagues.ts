import type { FlagCode } from "../config/leagues.ts";

export const EUROPE = ["ENG", "ESP", "GER", "ITA", "FRA", "POR", "TUR", "NED"] as const;
export const SOUTH_AMERICA = ["BRA", "ARG", "URU", "COL"] as const;
export const COUNTRIES = [...EUROPE, ...SOUTH_AMERICA] as const;
export type Country = (typeof COUNTRIES)[number];
export const CUPS = ["champions", "europa", "conference", "libertadores", "sudamericana"] as const;
export type Cup = (typeof CUPS)[number];
export type Club = { id: number; name: string; shortName: string; tla: string; crest: string };
export type League = { country: Country; flag: FlagCode; names: [string, string, ...string[]]; clubs: Club[] };

export const SEASON_DAYS = 60;
type Scores = {
  points: Record<number, number>;
  /** UTC milliseconds at which each club reached its current points total. */
  last: Record<number, number>;
};
export type Season = Scores & {
  number: number;
  /** Portion of the domestic points total earned as weekly prizes. */
  bonusPoints?: Record<number, number>;
  /** UTC days since the Unix epoch. Season one starts with the first point. */
  startDay: number | null;
  /** Starting order for each division, also the final tie-breaker. */
  divisions: Record<Country, [number[], number[], ...number[][]]>;
  /** Monday when weekly scoring first became available, possibly mid-season. */
  weeklyStart?: number;
  /** Only points earned in this season, grouped by the UTC day of each Monday. */
  weeks?: Record<number, Scores>;
  /** Qualified clubs in seed order, fixed by the previous season's final tables. */
  entries?: Record<Cup, number[]>;
  /** Domestic points split by knockout round, starting at index zero. */
  roundPoints?: Record<number, number[]>;
};

function comparePoints({ points, last }: Season, a: number, b: number): number {
  return (points[b] ?? 0) - (points[a] ?? 0) || (last[a] ?? 0) - (last[b] ?? 0);
}

export function clubTier(season: Season, country: Country, id: number): number {
  return season.divisions[country].findIndex(clubs => clubs.includes(id));
}

export function rank(season: Season, country: Country, tier: number): number[] {
  // Stable sort preserves the starting order on exact ties, including zero points.
  return [...season.divisions[country][tier]!].sort((a, b) => comparePoints(season, a, b));
}

export function promotionLimit(country: Country): 3 | 4 {
  return country === "BRA" ? 4 : 3;
}

/** Each lower-tier side must earn at least one point to claim a promotion place. */
export function promotionCount(season: Season, country: Country, fromTier = 1): number {
  const eligible = (season.divisions[country][fromTier] ?? []).filter(id => (season.points[id] ?? 0) > 0);
  return Math.min(promotionLimit(country), eligible.length);
}

/** One-based positions in the top division, including the champion. */
export function qualification(country: Country, position: number): Cup | null {
  if (!Number.isInteger(position) || position < 1) return null;
  if (SOUTH_AMERICA.some(c => c === country)) {
    const slots = country === "BRA" || country === "ARG" ? 5 : 3;
    if (position <= slots) return "libertadores";
    return position <= slots * 2 ? "sudamericana" : null;
  }
  if (position <= 4) return "champions";
  if (position <= 8) return "europa";
  return position <= 12 ? "conference" : null;
}

export function cupRoundDays(cup: Cup): number {
  return SEASON_DAYS / (cup === "libertadores" || cup === "sudamericana" ? 4 : 5);
}

export function roundDays(country: Country): number {
  return cupRoundDays(qualification(country, 1)!);
}

/** Use only the completed Fan Leagues tables. Leave the original season intact for history. */
export function advance(season: Season): Season {
  if (season.startDay === null) throw new Error("Cannot advance a season before its first point");
  const divisions = { ...season.divisions };
  const entries: Record<Cup, number[]> = { champions: [], europa: [], conference: [], libertadores: [], sudamericana: [] };
  const positions = new Map<number, number>();
  for (const country of COUNTRIES) {
    const top = rank(season, country, 0);
    top.forEach((id, index) => {
      const cup = qualification(country, index + 1);
      if (!cup) return;
      entries[cup].push(id);
      positions.set(id, index + 1);
    });
    const lower = rank(season, country, 1);
    const up = promotionCount(season, country);
    const stay = top.length - up;
    const third = season.divisions[country][2] && rank(season, country, 2);
    const fromThird = promotionCount(season, country, 2);
    const drop = lower.length - fromThird;
    // Tied clubs carry over their previous finish, with the higher division first.
    divisions[country] = [
      top.slice(0, stay).concat(lower.slice(0, up)),
      top.slice(stay).concat(lower.slice(up, drop), third?.slice(0, fromThird) ?? []),
      ...(third ? [lower.slice(drop).concat(third.slice(fromThird))] : []),
    ];
  }
  // Preserve country order on an exact tie between clubs from different countries.
  for (const cup of CUPS) {
    entries[cup].sort((a, b) => positions.get(a)! - positions.get(b)! || comparePoints(season, a, b));
  }
  return {
    number: season.number + 1, startDay: season.startDay + SEASON_DAYS, divisions, points: {}, last: {}, entries,
    ...(season.weeklyStart !== undefined && { weeklyStart: season.weeklyStart }),
  };
}

export type CupTie = {
  home: number | null;
  away: number | null;
  homePoints: number;
  awayPoints: number;
  winner: number | null;
};

export type CupRound = {
  index: number;
  startDay: number;
  /** First UTC day of the next round, exclusive. */
  endDay: number;
  status: "upcoming" | "live" | "complete";
  ties: CupTie[];
};

function openingDraw(season: Season, seeds: number[]): number[] {
  const countries = new Map<number, Country>();
  for (const country of COUNTRIES) {
    for (const id of season.divisions[country].flat()) countries.set(id, country);
  }
  // Pair strongest with weakest. Each country supplies fewer clubs than there
  // are ties, so a domestic pairing can always swap opponents with another tie.
  const half = seeds.length / 2;
  const opponents = seeds.slice(half).reverse();
  for (let i = 0; i < half; i++) {
    const country = countries.get(seeds[i]!);
    if (countries.get(opponents[i]!) !== country) continue;
    let swap = -1;
    for (let j = 0; j < half; j++) {
      if (countries.get(seeds[j]!) === country || countries.get(opponents[j]!) === country) continue;
      if (swap === -1 || Math.abs(j - i) < Math.abs(swap - i)) swap = j;
    }
    if (swap !== -1) [opponents[i], opponents[swap]] = [opponents[swap]!, opponents[i]!];
  }
  // Mirror bracket halves so the two top seeds can meet only in the final.
  let order = [0];
  while (order.length < half) {
    order = order.flatMap(i => [i, 2 * order.length - 1 - i]);
  }
  return order.flatMap(i => [seeds[i]!, opponents[i]!]);
}

/** Reconstruct the bracket on an epoch day. No live result can advance a club early. */
export function cupBracket(season: Season, cup: Cup, day: number): CupRound[] {
  const seeds = season.entries?.[cup];
  const duration = cupRoundDays(cup);
  const count = SEASON_DAYS / duration;
  if (season.number < 2 || season.startDay === null || seeds?.length !== 2 ** count) return [];
  const rounds: CupRound[] = [];
  let clubs: (number | null)[] = openingDraw(season, seeds);
  for (let index = 0; index < count; index++) {
    const startDay = season.startDay + index * duration;
    const endDay = startDay + duration;
    const status = day < startDay ? "upcoming" : day < endDay ? "live" : "complete";
    const ties: CupTie[] = [];
    const points = (id: number | null) => id === null || status === "upcoming" ? 0 : season.roundPoints?.[id]?.[index] ?? 0;
    for (let i = 0; i < clubs.length; i += 2) {
      const home = clubs[i] ?? null;
      const away = clubs[i + 1] ?? null;
      const homePoints = points(home);
      const awayPoints = points(away);
      let winner = null;
      if (status === "complete" && home !== null && away !== null) {
        winner = (homePoints - awayPoints || seeds.indexOf(away) - seeds.indexOf(home)) > 0 ? home : away;
      }
      ties.push({ home, away, homePoints, awayPoints, winner });
    }
    rounds.push({ index, startDay, endDay, status, ties });
    clubs = ties.map(tie => tie.winner);
  }
  return rounds;
}
