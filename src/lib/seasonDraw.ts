import { PLAYOFF_ID_BASE } from "../engine/playoffs.ts";
export type Slot = { id: number; homeId: number; awayId: number; matchday: number };
export type DrawRegistration = Slot & { round: string };

export function validateRegistration(game: DrawRegistration, teams: readonly number[], legs: number) {
  const { id, homeId, awayId, matchday } = game;
  if (Object.keys(game).some(key => !["round", "id", "homeId", "awayId", "matchday"].includes(key)) ||
      ![id, homeId, awayId, matchday].every(n => Number.isSafeInteger(n) && n > 0) ||
      id >= PLAYOFF_ID_BASE || matchday > legs || homeId === awayId ||
      !teams.includes(homeId) || !teams.includes(awayId))
    throw new Error("Invalid draw registration " + id);
}

export function attachDraw(draw: DrawRegistration[], rounds: readonly { key: string; legs?: number }[],
  table: { games: Slot[]; playoffs: Slot[] }, byId: Map<number, Slot>) {
  const teams = table.games.flatMap(g => [g.homeId, g.awayId]);
  for (const game of draw) {
    const index = rounds.findIndex(r => r.key === game.round);
    if (byId.has(game.id) || index < 0) throw new Error("Invalid playoff game " + game.id);
    validateRegistration(game, teams, rounds[index]!.legs ?? 1);
    // The engine numbers playoff matchdays across the whole knockout phase.
    const matchday = rounds.slice(0, index).reduce((n, r) => n + (r.legs ?? 1), game.matchday);
    const slot = { id: game.id, homeId: game.homeId, awayId: game.awayId, matchday };
    table.playoffs.push(slot);
    byId.set(game.id, slot);
  }
}
