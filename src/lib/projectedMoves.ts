import type { ProjectedEntry } from "./projected.ts";

/** A club's move in the projected table since the round before: places up (positive) or down (negative). */
export interface ProjectedMove {
  id: number;
  d: number;
}

/**
 * The clubs whose projected place moved most since the entry before (issue #257: the cards beside the projected
 * table): the biggest climber and the biggest faller, the first in `ids`' order on a tie. None after a new model
 * (its moves aren't the results'), with no entry before, or for a club not in both entries.
 */
export function biggestMoves(entry: ProjectedEntry, before: ProjectedEntry | undefined, ids: readonly number[]): { climber?: ProjectedMove; faller?: ProjectedMove } {
  if (!before || entry.modelChange) return {};
  let climber: ProjectedMove | undefined;
  let faller: ProjectedMove | undefined;
  for (const id of ids) {
    const now = entry.teams[id]?.place;
    const then = before.teams[id]?.place;
    if (now === undefined || then === undefined) continue;
    const d = then - now;
    if (d > 0 && (!climber || d > climber.d)) climber = { id, d };
    if (d < 0 && (!faller || d < faller.d)) faller = { id, d };
  }
  return { ...(climber ? { climber } : {}), ...(faller ? { faller } : {}) };
}
