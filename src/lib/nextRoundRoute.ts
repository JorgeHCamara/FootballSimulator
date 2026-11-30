import { continents, type CompetitionConfig } from "../config/competitions.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { cacheOnly } from "./cacheOnly.ts";
import type { NextUpView } from "./nextUpView.ts";
import { untracked } from "./untrackedRead.ts";

/*
 * /api/next-round/<locale>/<slug> (src/app/api/next-round/[locale]/[slug]/route.ts):
 * the home page's "Next up" for a competition picked in its picker
 * (src/components/NextUpHub.tsx), as JSON (NextUpView: the round's shown
 * games and four movers, about 2–4 KB).
 *
 * Read-only: it reads what the competition's own page has put in the data
 * cache, inside cacheOnly (src/lib/cacheOnly.ts), so it never asks ESPN or
 * another feed and never runs a season simulation; it writes no entry, tag or
 * page. Untracked as well, like the home page's own reads
 * (src/lib/untrackedRead.ts): no entry's tags or clock are collected for it. When the cache has nothing for the competition, it answers "no data"
 * (kept a minute by the CDN) and the picker links to the competition's page.
 * Its answers are kept by the CDN (s-maxage, then served stale while one is
 * renewed), so repeat picks don't run a function. Only the picker's
 * competitions (continents()) and languages: anything else is a 404 kept a day.
 */

export const NEXT_ROUND_CACHE = "public, s-maxage=1800, stale-while-revalidate=86400";
export const NO_DATA_CACHE = "public, s-maxage=60";
export const NOT_FOUND_CACHE = "public, max-age=3600, s-maxage=86400";

const LOCALES: readonly SiteLocale[] = ["en", "pt", "es"];

/** Every competition the picker lists, by slug. */
const PICKER = new Map<string, CompetitionConfig>(continents().flatMap((g) => g.countries.flatMap((c) => c.leagues.map((l) => [l.slug, l] as const))));

/** "No data": the competition's page instead. */
export interface NoNextRound {
  none: true;
  page: string;
}

const json = (body: unknown, cache: string, status = 200) => Response.json(body, { status, headers: { "Cache-Control": cache, "X-Robots-Tag": "noindex" } });

/** The route's answer; `load` is loadNextUpView (passed in so the tests can run the route without Next). */
export async function nextRoundResponse(locale: string, slug: string, load: (c: CompetitionConfig, locale: SiteLocale) => Promise<NextUpView | undefined>): Promise<Response> {
  const competition = PICKER.get(slug);
  if (!competition || !(LOCALES as readonly string[]).includes(locale)) return new Response(null, { status: 404, headers: { "Cache-Control": NOT_FOUND_CACHE, "X-Robots-Tag": "noindex" } });
  const none: NoNextRound = { none: true, page: `/${competition.slug}` };
  try {
    const view = await untracked(() => cacheOnly(() => load(competition, locale as SiteLocale)));
    return view ? json(view, NEXT_ROUND_CACHE) : json(none, NO_DATA_CACHE);
  } catch (error) {
    // Not in the data cache (NotCached), or anything else: never worked out here.
    console.warn(`next-round ${slug}: no data (${error instanceof Error ? error.message : String(error)})`);
    return json(none, NO_DATA_CACHE);
  }
}
