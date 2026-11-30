import { AsyncLocalStorage } from "node:async_hooks";

/*
 * Cache-only reads, for the share cards (opengraph images, the movers card).
 *
 * A card is drawn by a function whenever the CDN doesn't have it. It used to
 * read the league's data and outlook the way a page does, so a card drawn
 * after the refresh job expired its league's tags downloaded the season from
 * ESPN (4–6 MB) and ran the 10,000-season Monte Carlo itself, and a share
 * card ran its own 10,000 seasons on every draw. Inside `cacheOnly`, the
 * same readers only read what is already in Next's data cache: every way out
 * to a feed (ESPN, football-data.org, the published files on GitHub) and the
 * start of a new season run throws NotCached instead of working. The data
 * cache keys are untouched (the checks sit below the cached functions), so a
 * card reads exactly the entries the pages wrote. A card that finds nothing
 * falls back (yesterday's snapshot, then the branded card, see
 * src/lib/cardSnapshot.ts).
 */

/** What a cache-only read throws instead of fetching or simulating. */
export class NotCached extends Error {
  constructor(what: string) {
    super(`not in the data cache (cache-only read): ${what}`);
    this.name = "NotCached";
  }
}

const mode = new AsyncLocalStorage<true>();

/** Runs `work` reading only what's cached: see above. */
export const cacheOnly = <T>(work: () => Promise<T>): Promise<T> => mode.run(true, work);

/** Is this call inside cacheOnly? */
export const isCacheOnly = (): boolean => mode.getStore() === true;

/** At a fetch or a simulation: inside cacheOnly, throws NotCached instead of letting it run. */
export function refuseWork(what: string): void {
  if (isCacheOnly()) throw new NotCached(what);
}

export const isNotCached = (error: unknown): error is NotCached => error instanceof NotCached;
