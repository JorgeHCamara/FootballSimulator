import type { ZoneKind } from "../config/leagues.ts";
import type { Fixture, TeamId } from "../engine/types.ts";
import type { HeadlineChance, HeadlineKind } from "./clubOutlook.ts";
import type { OddsSnapshot } from "./snapshots.ts";

/*
 * A club's season so far, from the odds snapshots already committed (src/data/snapshots, issue #181): its headline
 * chances after each round, and the round that moved its main chance most, with the game behind it. Nothing here
 * simulates or fetches anything: the club page reads the same snapshots the odds reports do.
 */

/** One headline chance (title, a continental place, relegation…) after each round the snapshots cover. */
export interface TrendLine {
  kind: HeadlineKind;
  zone: ZoneKind;
  /** "playoffWin": what winning it is ("MLS Cup"). */
  name?: string;
  points: { round: number; chance: number }[];
}

/** The fewest rounds a trend needs (one round is a point, not a trend). */
export const TREND_MIN_ROUNDS = 2;

/**
 * The club's headline chances after each round of `snapshots` (one season's, in round order), the zones its
 * headline has, as the snapshots kept them (a zone a snapshot doesn't list for the club is 0%). A round where the
 * club isn't in the snapshot (it joined later) is left out. Null with fewer than TREND_MIN_ROUNDS rounds, or when
 * no headline chance is in the snapshots (a play-off's winner, which the snapshots don't keep).
 */
export function clubTrend(snapshots: readonly OddsSnapshot[], teamId: TeamId, headline: readonly HeadlineChance[]): TrendLine[] | null {
  if (snapshots.length < TREND_MIN_ROUNDS) return null;
  const own = snapshots.flatMap((s) => {
    const team = s.teams[String(teamId)];
    return team ? [{ round: s.round, chances: team.chances }] : [];
  });
  const seen = new Set<ZoneKind>();
  const lines = headline.flatMap((h): TrendLine[] => {
    // A zone the snapshots keep for some club (a zone none of them lists, a play-off's winner, has no trend).
    const kept = snapshots.some((s) => Object.values(s.teams).some((t) => t.chances[h.zone] !== undefined));
    if (seen.has(h.zone) || !kept) return [];
    seen.add(h.zone);
    const points = own.map((s) => ({ round: s.round, chance: s.chances[h.zone] ?? 0 }));
    return points.length >= TREND_MIN_ROUNDS ? [{ kind: h.kind, zone: h.zone, ...(h.name ? { name: h.name } : {}), points }] : [];
  });
  return lines.length ? lines : null;
}

/** The club's main chance: the line that rose highest at any point (a title race for a leader, relegation for a club near the bottom). */
export const mainLine = (lines: readonly TrendLine[]): TrendLine => lines.reduce((best, line) => (Math.max(...line.points.map((p) => p.chance)) > Math.max(...best.points.map((p) => p.chance)) ? line : best));

/** A swing smaller than this (three points) isn't worth a sentence. */
export const SWING_MIN = 0.03;

export interface Swing {
  line: TrendLine;
  /** The round after which it moved, and from what to what. */
  round: number;
  from: number;
  to: number;
  /** The club's game in that round (its last, when it played twice), or none: other results moved it. */
  game?: { opponentId: TeamId; home: boolean; goalsFor: number; goalsAgainst: number; result: "win" | "draw" | "loss" };
}

/**
 * The round that moved the club's main chance most (the largest change between two reports in a row, the later
 * round on a tie), and the club's game between the two reports (by kick-off, within the earlier report's moment and
 * the later one's), if it played. Undefined when no change reaches SWING_MIN.
 */
export function biggestSwing(lines: readonly TrendLine[], snapshots: readonly OddsSnapshot[], teamId: TeamId, fixtures: readonly Fixture[]): Swing | undefined {
  if (!lines.length) return undefined;
  const line = mainLine(lines);
  let best: { i: number; delta: number } | undefined;
  for (let i = 1; i < line.points.length; i++) {
    const delta = Math.abs(line.points[i]!.chance - line.points[i - 1]!.chance);
    if (delta >= SWING_MIN && (!best || delta >= best.delta)) best = { i, delta };
  }
  if (!best) return undefined;
  const before = line.points[best.i - 1]!;
  const after = line.points[best.i]!;
  const asOf = (round: number) => snapshots.find((s) => s.round === round)?.asOf ?? "";
  const [start, end] = [asOf(before.round), asOf(after.round)];
  const played = fixtures
    .filter((f) => f.result && (f.homeId === teamId || f.awayId === teamId) && f.utcDate > start && f.utcDate <= end)
    .sort((a, b) => a.utcDate.localeCompare(b.utcDate))
    .at(-1);
  const swing: Swing = { line, round: after.round, from: before.chance, to: after.chance };
  if (played) {
    const home = played.homeId === teamId;
    const goalsFor = home ? played.result!.home : played.result!.away;
    const goalsAgainst = home ? played.result!.away : played.result!.home;
    swing.game = { opponentId: home ? played.awayId : played.homeId, home, goalsFor, goalsAgainst, result: goalsFor > goalsAgainst ? "win" : goalsFor < goalsAgainst ? "loss" : "draw" };
  }
  return swing;
}

/** The club's next `count` games still to play, soonest first. */
export const nextGames = (fixtures: readonly Fixture[], teamId: TeamId, count = 3): Fixture[] =>
  fixtures
    .filter((f) => !f.result && (f.homeId === teamId || f.awayId === teamId))
    .sort((a, b) => a.utcDate.localeCompare(b.utcDate))
    .slice(0, count);
