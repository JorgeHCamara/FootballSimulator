import { currentBattleRound } from "./pollStore.ts";
import { untracked } from "./untrackedRead.ts";

// Keep Home's hourly ISR independent of the clock's no-store Redis read.
// Builds without runtime credentials can still render both section links.
export async function homeBattleWeek(): Promise<number | null> {
  const round = await untracked(() => currentBattleRound().catch(() => null));
  return round?.week ?? null;
}
