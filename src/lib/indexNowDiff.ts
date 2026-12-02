/*
 * What IndexNow is told after a run (scripts/indexnow.ts): the sitemap's addresses compared with the last run's.
 * Pure, so it's tested without the network.
 */

/** A sitemap's addresses and, where it gives one, when each last changed (its <lastmod>; "" without). */
export type SitemapState = Record<string, string>;

export interface SitemapDiff {
  /** In the sitemap now, not last time. */
  added: string[];
  /** In both, with another <lastmod>. */
  changed: string[];
  /** Last time's, gone now (IndexNow is told so the engines recrawl and drop them). */
  removed: string[];
  unchanged: string[];
}

/** Each address's state now against the last run's; no last run (`previous` undefined): every address is new. */
export function diffSitemaps(previous: SitemapState | undefined, current: SitemapState): SitemapDiff {
  const before = previous ?? {};
  const added: string[] = [];
  const changed: string[] = [];
  const unchanged: string[] = [];
  for (const [url, lastmod] of Object.entries(current)) {
    if (!(url in before)) added.push(url);
    else if (before[url] !== lastmod) changed.push(url);
    else unchanged.push(url);
  }
  const removed = Object.keys(before).filter((url) => !(url in current));
  const sort = (list: string[]) => list.sort();
  return { added: sort(added), changed: sort(changed), removed: sort(removed), unchanged: sort(unchanged) };
}

/** The addresses to send: new, changed and removed ones, each once. */
export const toSubmit = (diff: SitemapDiff): string[] => [...new Set([...diff.added, ...diff.changed, ...diff.removed])];

/** `urls` in requests of at most `size` (IndexNow takes 10,000 a request). */
export function batches<T>(urls: readonly T[], size: number): T[][] {
  if (size < 1) throw new Error(`batch size ${size}`);
  const out: T[][] = [];
  for (let i = 0; i < urls.length; i += size) out.push(urls.slice(i, i + size));
  return out;
}

/** The addresses and <lastmod>s of a sitemap piece's XML (<url> entries). */
export function parseSitemap(xml: string): SitemapState {
  const state: SitemapState = {};
  for (const [, body] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>([^<]+)<\/loc>/.exec(body!)?.[1]?.trim();
    if (loc) state[loc] = /<lastmod>([^<]+)<\/lastmod>/.exec(body!)?.[1]?.trim() ?? "";
  }
  return state;
}

/** A sitemap index's pieces (<sitemap><loc>), or none for a plain sitemap. */
export const sitemapPieces = (xml: string): string[] => (xml.includes("<sitemapindex") ? [...xml.matchAll(/<sitemap>[\s\S]*?<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!.trim()) : []);
