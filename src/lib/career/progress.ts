import type { MatchResult } from "./engine.ts";
import type { SeasonRecord } from "./game.ts";

export type PlayerLine = Pick<SeasonRecord, "apps" | "goals" | "assists" | "cleanSheets">;

/** The simulation awards player stats for the season as a whole, including cup appearances.
 * Reveal them against the schedule, team goals and shutouts without inventing match events. */
export function playerProgress(total: PlayerLine, games: MatchResult[], played: number): PlayerLine {
  let goals = 0, sheets = 0, goalsSoFar = 0, sheetsSoFar = 0;
  for (const [i, game] of games.entries()) {
    goals += game.gf;
    if (!game.ga) sheets++;
    if (i < played) {
      goalsSoFar = goals;
      sheetsSoFar = sheets;
    }
  }
  const contributions = total.goals + total.assists;
  const earned = goals ? Math.floor(contributions * goalsSoFar / goals) : 0;
  const scored = contributions ? Math.round(earned * total.goals / contributions) : 0;
  const cleanSheets = sheets ? Math.floor(total.cleanSheets * sheetsSoFar / sheets) : 0;
  const apps = Math.min(total.apps, Math.max(Math.round(total.apps * played / games.length), cleanSheets, earned ? 1 : 0));
  return { apps, goals: scored, assists: earned - scored, cleanSheets };
}
