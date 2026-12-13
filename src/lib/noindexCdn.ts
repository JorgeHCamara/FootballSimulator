import { CDN_ONLY_NOINDEX_PAGES, CHANCES_CDN_SECONDS, CHANCES_CDN_STALE_SECONDS, ROUND_CDN_SECONDS, ROUND_CDN_STALE_SECONDS } from "./costChoices.ts";

/*
 * Choice F (src/lib/costChoices.ts): the cache headers that make a club's chance pages and the round reports CDN-only.
 * next.config.ts calls it; it imports nothing but the constants, so the build's config load stays light.
 *
 * Both pages render on request (`dynamic = "force-dynamic"`), so they write nothing to the ISR store; these headers let
 * Vercel's CDN keep what they render. Each pattern matches the page's own address only: the route's other files
 * (the round's movers-image and opengraph-image, the /odds hub's opengraph-image) keep their own headers.
 */

/** A club's chance pages: the outcomes chancePages.ts knows (OUTCOMES; a test checks they agree). */
export const CHANCE_OUTCOMES = ["title", "promotion", "playoffs", "relegation"] as const;

/** A club's chance page, in every language. */
export const CHANCES_SOURCE = `/:locale(en|pt|es)/:league/team/:teamSlug/chances/:outcome(${CHANCE_OUTCOMES.join("|")})`;

/** A round report (its address is matchday-{n} in every language: oddsReports.ts roundFromParam), not the hub's card. */
export const ROUND_SOURCE = "/:locale(en|pt|es)/:league/odds/:round(matchday-[0-9]{1,3})";

/** A CDN-only page's headers: the CDN keeps it `seconds`, then serves the old copy up to `stale` more while it renders anew; browsers ask each time. */
export function cdnHeaders(seconds: number, stale: number): { key: string; value: string }[] {
  return [
    { key: "Cache-Control", value: `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=${stale}` },
    // Vercel's CDN reads this one first, and the function's own Cache-Control (private for a request-time render) can't override it.
    { key: "Vercel-CDN-Cache-Control", value: `max-age=${seconds}, stale-while-revalidate=${stale}` },
  ];
}

export interface NoindexRules {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

/** The rules next.config.ts adds: none while the choice is off. */
export function noindexCdnRules(enabled = CDN_ONLY_NOINDEX_PAGES): NoindexRules {
  if (!enabled) return { headers: [] };
  return {
    headers: [
      { source: CHANCES_SOURCE, headers: cdnHeaders(CHANCES_CDN_SECONDS, CHANCES_CDN_STALE_SECONDS) },
      { source: ROUND_SOURCE, headers: cdnHeaders(ROUND_CDN_SECONDS, ROUND_CDN_STALE_SECONDS) },
    ],
  };
}
