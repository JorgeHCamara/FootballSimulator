import { CDN_ONLY_SETTLED_PAGES, SETTLED_CDN_SECONDS, SETTLED_CDN_STALE_SECONDS, SETTLED_MATCH_DAYS } from "./costChoices.ts";

/*
 * Choice D (src/lib/costChoices.ts): the rewrite and the header that make a settled match page CDN-only. next.config.ts
 * calls it; it imports nothing but the constants, so the build's config load stays light.
 *
 * A page's own code can't tell Vercel to cache it (a page sets no headers) and can't be ISR and not stored. So the
 * addresses old enough to be settled are rewritten, at the edge, to a sibling route that renders on request
 * (src/app/[locale]/[league]/settled-match/[matchSlug]: the same page, `force-dynamic`), and given the cache header there.
 * "Old enough" is decided once, when the config loads (the build on Vercel): addresses dated on or before the date
 * SETTLED_MATCH_DAYS + 2 days earlier. Such an address is certainly settled from the day after (settleTime: the
 * address's date at noon UTC + 1 day + SETTLED_MATCH_DAYS), whenever it's visited, and a game that settles between two
 * deploys stays an ISR page until the next one: conservative, never a settled page rendered per request without the cache.
 */

const DAY = 86_400_000;

/** The route that renders a settled page on request (a sibling of match/, same page). */
export const SETTLED_ROUTE = "settled-match";

/** The latest address date (YYYY-MM-DD) that is CDN-only when the config loads at `now`. */
export const settledCutoff = (now = Date.now()) => new Date(now - (SETTLED_MATCH_DAYS + 2) * DAY).toISOString().slice(0, 10);

const pad = (n: number) => String(n).padStart(2, "0");
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/**
 * A path-to-regexp pattern (no capturing groups) for a date written YYYY-MM-DD on or before `cutoff`: an earlier year
 * (from 2020), an earlier month of the cutoff's year, or an earlier or equal day of its month.
 */
export function dateOnOrBefore(cutoff: string): string {
  const [year, month, day] = cutoff.split("-").map(Number) as [number, number, number];
  const parts = [
    ...(year > 2020 ? [`(?:${range(2020, year - 1).join("|")})-[0-9]{2}-[0-9]{2}`] : []),
    ...(month > 1 ? [`${year}-(?:${range(1, month - 1).map(pad).join("|")})-[0-9]{2}`] : []),
    `${year}-${pad(month)}-(?:${range(1, day).map(pad).join("|")})`,
  ];
  return `(?:${parts.join("|")})`;
}

/** The address of a match page that is CDN-only: its slug ends with a date on or before the cutoff. */
export const settledSource = (cutoff: string) => `/:locale(en|pt|es)/:league/match/:matchSlug([^/]+-${dateOnOrBefore(cutoff)})`;

/** The cache header of a CDN-only page: the CDN keeps it; browsers ask each time (as the impact route does). */
export const SETTLED_CACHE_CONTROL = `public, max-age=0, s-maxage=${SETTLED_CDN_SECONDS}, stale-while-revalidate=${SETTLED_CDN_STALE_SECONDS}`;

export interface SettledRules {
  rewrites: { source: string; destination: string }[];
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

/** The rules next.config.ts adds: none while the choice is off. */
export function settledCdnRules(now = Date.now(), enabled = CDN_ONLY_SETTLED_PAGES): SettledRules {
  if (!enabled) return { rewrites: [], headers: [] };
  const source = settledSource(settledCutoff(now));
  return {
    rewrites: [{ source, destination: `/:locale/:league/${SETTLED_ROUTE}/:matchSlug` }],
    headers: [
      {
        source,
        headers: [
          { key: "Cache-Control", value: SETTLED_CACHE_CONTROL },
          // Vercel's CDN reads this one first, and the function's own Cache-Control (private for a request-time render) can't override it.
          { key: "Vercel-CDN-Cache-Control", value: `max-age=${SETTLED_CDN_SECONDS}, stale-while-revalidate=${SETTLED_CDN_STALE_SECONDS}` },
        ],
      },
    ],
  };
}
