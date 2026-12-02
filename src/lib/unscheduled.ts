import type { Fixture } from "../engine/types.ts";

/*
 * A new season shown before its whole calendar is out (issue #177: ESPN may list only the Brasileirão's first rounds
 * in January). Its chances need every game of the season, so the games a double round robin still owes (each club at
 * home to every other) stand in for the unpublished ones: simulated, never shown as games (no date of their own on any
 * page, no match page, no prediction). As the league publishes them, the real games replace them.
 */

/** Ids of the stand-in games: one per home and away club, the same on every load (4,000,000,000 + home × 100,000 + away). */
export const UNSCHEDULED_ID_BASE = 4_000_000_000;

const DAY = 86_400_000;

/**
 * The games a double round robin (each club at home to every other, `gamesPerTeam` = 2 × (clubs − 1)) owes beyond
 * the published `fixtures`: in rounds after the last published one, each club at most once a round, a week apart.
 * None when the league isn't a double round robin of the clubs in its games, or nothing is missing.
 */
export function unscheduledGames(fixtures: readonly Fixture[], gamesPerTeam: number): Fixture[] {
  const clubs = [...new Set(fixtures.flatMap((f) => [f.homeId, f.awayId]))].sort((a, b) => a - b);
  if (clubs.length < 2 || gamesPerTeam !== 2 * (clubs.length - 1) || clubs.some((id) => id >= 100_000)) return [];
  const listed = new Set(fixtures.map((f) => `${f.homeId}-${f.awayId}`));
  let missing = clubs.flatMap((home) => clubs.filter((away) => away !== home && !listed.has(`${home}-${away}`)).map((away) => [home, away] as const));
  if (!missing.length) return [];
  const lastRound = Math.max(...fixtures.map((f) => f.matchday));
  const lastDate = Math.max(...fixtures.map((f) => Date.parse(f.utcDate)));
  const out: Fixture[] = [];
  for (let round = 1; missing.length; round++) {
    const busy = new Set<number>();
    const left: (readonly [number, number])[] = [];
    for (const [home, away] of missing) {
      if (busy.has(home) || busy.has(away)) {
        left.push([home, away]);
        continue;
      }
      busy.add(home).add(away);
      out.push({ id: UNSCHEDULED_ID_BASE + home * 100_000 + away, matchday: lastRound + round, utcDate: new Date(lastDate + round * 7 * DAY).toISOString(), homeId: home, awayId: away, result: null });
    }
    missing = left;
  }
  return out;
}
