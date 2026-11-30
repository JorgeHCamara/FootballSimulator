import type { OutcomeProbabilities } from "../engine/match.ts";

/*
 * "Next up"'s rules and compact games (src/lib/nextRound.ts), shared with the
 * browser (src/components/NextUpHub.tsx): no server code here.
 */

/** A cup shows at most this many of its next round's games. */
export const CUP_SHOWN = 10;

/** "Fav": a home side at 55% or more to win, an away side at 40% or more. */
export const FAV_HOME = 0.55;
export const FAV_AWAY = 0.4;

/** The favourite of a game, if one is clear (FAV_HOME, FAV_AWAY). */
export function favourite(odds: Pick<OutcomeProbabilities, "home" | "away">): "home" | "away" | undefined {
  if (odds.home >= FAV_HOME) return "home";
  if (odds.away >= FAV_AWAY) return "away";
  return undefined;
}

/** Home, draw and away as whole percentages adding up to 100 (largest remainders). */
export function wholePercents(odds: OutcomeProbabilities): [number, number, number] {
  const raw = [odds.home, odds.draw, odds.away].map((p) => Math.max(0, p) * 100);
  const total = raw.reduce((a, b) => a + b, 0) || 1;
  const scaled = raw.map((x) => (x * 100) / total);
  const out = scaled.map(Math.floor) as [number, number, number];
  const order = [0, 1, 2].sort((a, b) => scaled[b]! - Math.floor(scaled[b]!) - (scaled[a]! - Math.floor(scaled[a]!)) || a - b);
  for (let k = 0; out[0] + out[1] + out[2] < 100; k++) out[order[k % 3]!]!++;
  return out;
}

/** The day ("2026-12-06") of a moment in a time zone. */
export const dayKey = (iso: string, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

/** Games grouped by their day in a time zone, in kick-off order. */
export function groupByDay<T>(games: readonly T[], kickoff: (game: T) => string, timeZone: string): { day: string; games: T[] }[] {
  const sorted = [...games].sort((a, b) => kickoff(a).localeCompare(kickoff(b)));
  const days: { day: string; games: T[] }[] = [];
  for (const game of sorted) {
    const day = dayKey(kickoff(game), timeZone);
    const last = days.at(-1);
    if (last?.day === day) last.games.push(game);
    else days.push({ day, games: [game] });
  }
  return days;
}

/** A round's games as shown: a league's all, a cup's next CUP_SHOWN by kick-off; and how many the round has. */
export function shownGames<T>(games: readonly T[], kickoff: (game: T) => string, cup: boolean): { shown: T[]; total: number } {
  const sorted = [...games].sort((a, b) => kickoff(a).localeCompare(kickoff(b)));
  return { shown: cup ? sorted.slice(0, CUP_SHOWN) : sorted, total: sorted.length };
}

/* What travels to the browser (the server's render and the route's JSON). */

/** A club: [id, short name, code, crest as packCrest writes it]. */
export type RoundClub = readonly [id: number, name: string, tla: string, crest: string];

/** A game: [id, kick-off (ISO), home, away, ground or "", home/draw/away as whole percentages (null: none), its page without the locale]. */
export type RoundGameData = readonly [id: number, kickoff: string, home: RoundClub, away: RoundClub, venue: string, pct: readonly [number, number, number] | null, href: string];
