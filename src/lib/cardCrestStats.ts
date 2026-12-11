import { AsyncLocalStorage } from "node:async_hooks";

/*
 * What a card's crests cost (issue #284), for its [perf] line (timedCard in
 * src/lib/cardPerf.ts); src/lib/cardCrests.ts counts into it. Apart from
 * cardCrests.ts on purpose: every card route logs its line, and this module
 * reads no file, so the routes that draw no crest don't trace the crests'
 * folder (src/config/fileTracing.ts).
 */

/** What one card's crests cost, for its [perf] line (timedCard in cardPerf.ts). */
export interface CrestStats {
  /** Fetches made (ESPN's crests, and the site's own where they aren't on disk), each address tried counted. */
  net: number;
  /** The site's own crests read from disk. */
  disk: number;
  /** Crests served from this instance's memory, or shared with a load already running. */
  mem: number;
  /** Milliseconds with at least one crest loading (wall time: crests load side by side). */
  ms: number;
}

interface CrestTally extends CrestStats {
  active: number;
  since: number;
}

const tallies = new AsyncLocalStorage<CrestTally>();

/** Runs `work` (a card's drawing), counting its crests: `stats` is filled in as they load. */
export function countingCrests<T>(work: () => Promise<T>): { result: Promise<T>; stats: CrestStats } {
  const tally: CrestTally = { net: 0, disk: 0, mem: 0, ms: 0, active: 0, since: 0 };
  return { result: tallies.run(tally, work), stats: tally };
}

/** A card's crest counts for its [perf] line; nothing for a card that drew no crest. */
export function crestFields({ net, disk, mem, ms }: CrestStats): { crestNet?: number; crestDisk?: number; crestMem?: number; crestMs?: number } {
  return net + disk + mem === 0 ? {} : { crestNet: net, crestDisk: disk, crestMem: mem, crestMs: Math.round(ms) };
}

export const countCrest = (what: "net" | "disk" | "mem") => {
  const tally = tallies.getStore();
  if (tally) tally[what]++;
};

/** Times a crest load into the card's tally (wall time while any crest of the card is loading). */
export async function timedCrest<T>(work: () => Promise<T>): Promise<T> {
  const tally = tallies.getStore();
  if (!tally) return work();
  if (tally.active++ === 0) tally.since = performance.now();
  try {
    return await work();
  } finally {
    if (--tally.active === 0) tally.ms += performance.now() - tally.since;
  }
}
