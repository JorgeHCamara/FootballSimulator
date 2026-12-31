import { DAY, type FanState } from "./fanLeagueState.ts";
import { COUNTRIES, SEASON_DAYS, type Country, type Season } from "./fanLeagues.ts";

// Pin to the first production week (Monday UTC) so later reads preserve closed awards.
export const TARGET_REWARDS_START = Date.UTC(2026, 11, 28) / DAY;
export const TARGET_WEEKS = 4;
export const MIN_WEEKLY_TARGET = 6;
export const TARGET_FLOOR_PERCENT = 25;
export const MIN_WEEKLY_BONUS = 5;
export const WEEKLY_SHARES = [100, 70, 50, 30, 20] as const;

export type WeeklyTable = Season & {
  startDay: number;
  /** Raw supporter totals from completed weeks, newest first. */
  priorPoints: Season["points"][];
};

export type WeeklyRow = {
  id: number;
  points: number;
  target: number;
  /** Percentage of this week's fixed target. Can exceed 100. */
  performance: number;
  /** Projected during the week, final at the next Monday boundary. */
  bonus: number;
};

/** UTC days since the Unix epoch. Day zero was a Thursday. */
export function monday(day: number): number {
  return Math.floor((day + 3) / 7) * 7 - 3;
}

/** Keep Monday's divisions and starting order even if a new season starts midweek. */
export function weekTable({ season, history }: Pick<FanState, "season" | "history">, startDay: number): WeeklyTable {
  const seasons = [season, ...history];
  const opening = seasons.find(s => s.startDay !== null && s.startDay <= startDay) ?? seasons.at(-1)!;
  const table: WeeklyTable = { number: opening.number, startDay, divisions: opening.divisions, points: {}, last: {}, priorPoints: [] };
  // Never certify a partial result if the first half aged out of the archive.
  if (opening.number > 1 && opening.startDay !== null && opening.startDay > startDay) return table;
  // Count idle weeks as zero, but never invent weeks before tracking began.
  // A club keeps its own history when promoted or relegated. A split week
  // contributes one combined score to the median, regardless of division.
  const launch = season.weeklyStart ?? seasons.find(s => s.number === 1)?.startDay;
  for (let offset = 0; offset <= TARGET_WEEKS; offset++) {
    const start = startDay - offset * 7;
    if (launch != null && start < monday(launch)) break;
    const totals: Season["points"] = offset ? {} : table.points;
    if (offset) table.priorPoints.push(totals);
    for (const s of seasons) {
      const week = s.weeks?.[start];
      if (!week) continue;
      for (const [club, points] of Object.entries(week.points)) {
        totals[+club] = (totals[+club] ?? 0) + points;
        if (!offset) table.last[+club] = Math.max(table.last[+club] ?? 0, week.last[+club]!);
      }
    }
  }
  return table;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle]! : (values[middle - 1]! + values[middle]!) / 2;
}

/** The division's minimum is frozen with the targets on Monday. Include
 * idle weeks within each history, but exclude clubs idle for the full window. */
function divisionTargets(table: WeeklyTable, country: Country, tier: number) {
  const active: number[] = [];
  const medians = table.divisions[country][tier]!.map(id => {
    const weeks = table.priorPoints.map(week => week[id] ?? 0);
    const value = median(weeks);
    if (weeks.some(n => n > 0)) active.push(value);
    return value;
  });
  const minimum = Math.max(MIN_WEEKLY_TARGET, Math.ceil(median(active) * TARGET_FLOOR_PERCENT / 100));
  return { minimum, medians };
}

export function weeklyMinimum(table: WeeklyTable, country: Country, tier: number): number {
  return divisionTargets(table, country, tier).minimum;
}

const milestones = [
  { percent: 100, multiplier: 1.25 },
  { percent: 150, multiplier: 1.5 },
  { percent: 200, multiplier: 2 },
] as const;

export function leaderMultiplier(points: number, target: number) {
  let multiplier = 1;
  for (const step of milestones) {
    if (points * 100 < target * step.percent) break;
    multiplier = step.multiplier;
  }
  return multiplier;
}

/** Pass every club's weekly points in performance order. An active Top 5
 * finish earns at least one point even if its percentage rounds to zero. */
export function weeklyBonuses(rankedPoints: number[], leaderTarget = Infinity): number[] {
  const winner = rankedPoints[0] ?? 0;
  const base = Math.min(winner, Math.max(MIN_WEEKLY_BONUS, median(rankedPoints.filter(n => n > 0))));
  let ceiling = winner;
  return WEEKLY_SHARES.map((share, i) => {
    // Only first gets the multiplier. Keep the unrounded base for every other share.
    const amount = i === 0 ? base * leaderMultiplier(winner, leaderTarget) : base * share / 100;
    const prize = Math.max(1, Math.round(amount));
    ceiling = Math.min(ceiling, rankedPoints[i] ?? 0, prize);
    return ceiling;
  });
}

/** Whole points still needed to reach the exact (possibly fractional) target. */
export function targetGap(row: Pick<WeeklyRow, "points" | "target">) {
  return Math.max(0, Math.ceil(row.target) - row.points);
}

// A Top 5 payout replaces the target reward, even when both would be +1.
function weeklyAward(prizes: number[], index: number, points: number, target: number) {
  return prizes[index] ?? (points >= target ? 1 : 0);
}

export function weeklyRanking(table: WeeklyTable, country: Country, tier: number): WeeklyRow[] {
  const { minimum, medians } = divisionTargets(table, country, tier);
  const rows = table.divisions[country][tier]!.map((id, i) => {
    const points = table.points[id] ?? 0;
    const target = Math.max(minimum, medians[i]!);
    return { id, points, target, performance: points * 100 / target, bonus: 0 };
  });
  // Compare the exact ratios before rounding for display. Stable sorting keeps
  // Monday's starting order when two clubs reached the same ratio together.
  rows.sort((a, b) => b.points * a.target - a.points * b.target
    || (table.last[a.id] ?? 0) - (table.last[b.id] ?? 0));
  const targetRewards = table.startDay >= TARGET_REWARDS_START;
  const prizes = weeklyBonuses(rows.map(row => row.points), targetRewards ? rows[0]?.target : undefined);
  rows.forEach((row, i) => {
    row.bonus = targetRewards ? weeklyAward(prizes, i, row.points, row.target) : (prizes[i] ?? 0);
  });
  return rows;
}

/** Only the first active club receives the title. */
export function weekWinner(table: WeeklyTable, country: Country, tier: number): number | undefined {
  const first = weeklyRanking(table, country, tier)[0];
  return first?.points ? first.id : undefined;
}

/** A later tie stays behind the rival, so the club must strictly beat its ratio. */
export function pointsToPass(row: WeeklyRow, rival: WeeklyRow): number {
  return Math.max(0, Math.floor(rival.points * row.target / rival.target) + 1 - row.points);
}

/** A rally can change both the finish and the prize base. Reinsert after
 * existing ties and apply the same caps as the standings and settlement. */
export function projectedWeeklyBonus(rows: WeeklyRow[], row: WeeklyRow, extra: number): number {
  if (extra <= 0) return row.bonus;
  const points = row.points + extra;
  const others = rows.filter(other => other.id !== row.id);
  const index = others.filter(other => other.points * row.target >= points * other.target).length;
  const scores = others.map(other => other.points);
  scores.splice(index, 0, points);
  const prizes = weeklyBonuses(scores, index === 0 ? row.target : others[0]?.target);
  return weeklyAward(prizes, index, points, row.target);
}

/** Use the exact target, including half points, and hold all rivals steady. */
export function nextMilestone(rows: WeeklyRow[]) {
  const leader = rows[0];
  if (!leader?.points) return;
  const step = milestones.find(m => leader.points * 100 < leader.target * m.percent);
  if (!step) return;
  const gap = Math.ceil(leader.target * step.percent / 100) - leader.points;
  return { gap, percent: step.percent, bonus: projectedWeeklyBonus(rows, leader, gap) };
}

/**
 * Score a domestic table from raw supporter totals. Only the season containing
 * Sunday gets the prize, including when Monday is the season rollover itself.
 * Keeping live counters raw makes a retry or simultaneous read harmless.
 */
export function withWeeklyBonuses(season: Season, previous: Season | undefined, day: number): Season {
  if (season.startDay === null || season.bonusPoints) return season;
  const cutoff = Math.min(day, season.startDay + SEASON_DAYS);
  const state = { season, history: previous ? [previous] : [] };
  let result: (Season & { bonusPoints: Record<number, number> }) | undefined;
  for (let start = monday(season.startDay); start + 7 <= cutoff; start += 7) {
    if (!season.weeks?.[start] && !previous?.weeks?.[start]) continue;
    const table = weekTable(state, start);
    for (const country of COUNTRIES) {
      for (const tier of table.divisions[country].keys()) {
        for (const { id, bonus } of weeklyRanking(table, country, tier)) {
          if (!bonus) continue;
          result ??= { ...season, points: { ...season.points }, last: { ...season.last }, bonusPoints: {} };
          result.points[id] = (result.points[id] ?? 0) + bonus;
          result.bonusPoints[id] = (result.bonusPoints[id] ?? 0) + bonus;
          result.last[id] = Math.max(result.last[id] ?? 0, (start + 7) * DAY);
        }
      }
    }
  }
  return result ?? season;
}
