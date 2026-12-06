// The file itself (".js"): these modules also run outside Next (scripts, tests), whose Node needs the extension.
import { unstable_cache } from "next/cache.js";
import { cardTag, type CardCache } from "./cardCache.ts";
import { cacheOnly, isNotCached, NotCached } from "./cacheOnly.ts";
import { cacheScope, keyedByParts } from "./dataCacheKey.ts";
import { countRead } from "./requestScope.ts";

/*
 * A card's snapshot: what it shows (its text and numbers, its crests by
 * address), kept in Next's data cache under the league's card tag (cardTag),
 * one small entry per card and language, taken again once a day.
 *
 * Cards used to read the league's live entries (its data, about 100 KB, and
 * its season run) like a page, so a card drawn after the refresh job had
 * expired them downloaded and simulated the league again. Now a card reads its
 * snapshot only: taken (cache-only, src/lib/cacheOnly.ts) from the entries the
 * pages have already read, so a card never fetches a feed or runs a season.
 * The refresh job never expires a card tag: a card follows new results when
 * its snapshot is next taken (the next day it's drawn), and the CDN keeps the
 * card three days on top (CARD_CACHE_HEADERS): it may lag its page by a few
 * days, never the page its card.
 *
 * Snapshots are keyed by the UTC day they're taken (the data cache can't
 * replace an entry that's still fresh): today's when it's there; else taken
 * now from the cached entries; else, when those aren't cached (expired by the
 * refresh job and no page has read them again yet), yesterday's; else nothing
 * (the caller draws the branded card, kept briefly).
 */

/** Bump when a snapshot's shape changes (what a card reads from it), so older ones are never read. */
export const CARD_SNAPSHOT_VERSION = 1;

const DAY_MS = 86_400_000;

/** How long a snapshot is kept: its day, and the next (when it's yesterday's). */
export const CARD_SNAPSHOT_KEEP_SECONDS = 2 * 86_400;

/** A snapshot's day: the UTC day number. */
export const snapshotDay = (now: number) => Math.floor(now / DAY_MS);

/** A snapshot's key: the card (its kind and what it names, its language) and its day, in this environment. */
export function cardSnapshotKey(parts: readonly string[], day: number, env: Record<string, string | undefined> = process.env): string[] {
  return ["card-snapshot", `v${CARD_SNAPSHOT_VERSION}`, cacheScope(env), ...parts, String(day)];
}

/** Outside a Next.js server or build (scripts, tests) there is no data cache. */
const noDataCache = (error: unknown) => error instanceof Error && error.message.includes("incrementalCache missing");

/**
 * Reads (no `value`) or stores (`value`) one snapshot entry, keyed by its
 * parts alone (keyedByParts): a read whose entry is missing throws NotCached,
 * and nothing is stored.
 */
function entry<T>(code: string, key: string[], slot: { value?: T }): Promise<T> {
  countRead("card-snapshot");
  return unstable_cache(
    keyedByParts(async () => {
      if (slot.value === undefined) throw new NotCached("card snapshot");
      return slot.value;
    }),
    key,
    { tags: [cardTag(code)], revalidate: CARD_SNAPSHOT_KEEP_SECONDS },
  )();
}

async function read<T>(code: string, key: string[]): Promise<T | undefined> {
  try {
    return await entry<T>(code, key, {});
  } catch (error) {
    if (isNotCached(error) || noDataCache(error)) return undefined;
    throw error;
  }
}

async function store<T>(code: string, key: string[], value: T): Promise<void> {
  try {
    await entry(code, key, { value });
  } catch (error) {
    if (!noDataCache(error)) console.warn(`card snapshot ${key.join("/")}: not stored:`, error);
  }
}

/** Where a card's snapshot came from (its [perf] line): "today", "taken" now, "yesterday". */
export type SnapshotFrom = "today" | "taken" | "yesterday";

/**
 * How long a card drawn from a snapshot may be kept (CARD_CACHE_HEADERS):
 * as its kind asks (`wanted`), except one drawn from yesterday's snapshot.
 * That one stands in exactly when today's couldn't be taken (the league's
 * data was just expired by new results and no page has read it again yet),
 * so it's known to be from before them: kept briefly ("brief", five
 * minutes), never three days or for good, so the card is drawn again from
 * today's snapshot soon.
 */
export const snapshotCache = (from: SnapshotFrom, wanted: CardCache): CardCache => (from === "yesterday" ? "brief" : wanted);

export type SnapshotRead<T> =
  | { value: T; from: SnapshotFrom }
  /** The address names nothing (`take` said so): a 404. */
  | { notFound: true }
  /** Nothing cached to draw from: the branded card, briefly. */
  | { missing: true };

/**
 * A card's snapshot (see above). `take` works it out from the data cache only
 * (it runs inside cacheOnly): its value, null when the address names nothing
 * (a club or game that isn't there), or a NotCached throw when what it needs
 * isn't cached. A value must survive JSON (no Map, no undefined in arrays).
 */
export async function cardSnapshot<T>(code: string, parts: readonly string[], take: () => Promise<T | null>, now = Date.now()): Promise<SnapshotRead<T>> {
  const day = snapshotDay(now);
  const today = cardSnapshotKey(parts, day);
  const kept = await read<T>(code, today);
  if (kept !== undefined) return { value: kept, from: "today" };
  let taken: T | null | undefined;
  try {
    taken = await cacheOnly(take);
  } catch (error) {
    if (!isNotCached(error)) console.warn(`card snapshot ${parts.join("/")}: not taken:`, error);
  }
  if (taken === null) return { notFound: true };
  if (taken !== undefined) {
    await store(code, today, taken);
    return { value: taken, from: "taken" };
  }
  const yesterday = await read<T>(code, cardSnapshotKey(parts, day - 1));
  return yesterday !== undefined ? { value: yesterday, from: "yesterday" } : { missing: true };
}
