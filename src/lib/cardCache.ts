import { SITE_URL } from "./site.ts";

/**
 * How long a share card may be kept by the CDN and by browsers. Every card but
 * the site's and the leagues' own (drawn at build time) is drawn by a function
 * on a request the CDN doesn't answer, so a card that's kept is one that isn't
 * drawn again for every crawler and link preview. No revalidate tag reaches
 * what the CDN keeps of a card (they're dynamic responses, not ISR): new
 * results never expire one. Vercel's CDN starts afresh with each deployment
 * and keeps a copy per region.
 * - final: a card that can't change (a played game, a past round's report,
 *   a scenario in a link): a year.
 * - live: a card of numbers that move with new results (a club's chances, an
 *   upcoming game's odds, the latest report): three days at the CDN, then
 *   served stale for up to a week while it's drawn again in the background
 *   (browsers an hour). Its numbers come from a card snapshot at most a day
 *   old (src/lib/cardSnapshot.ts), so a card can lag its page by a few days;
 *   the page links to the live numbers.
 * - brief: a stand-in (the clubs' initials for a crest that didn't load, the
 *   branded card when nothing was cached to draw from): soon drawn again,
 *   properly.
 */
export type CardCache = "final" | "live" | "brief";

/** Every crest a card asked for was drawn (a club without one has nothing to miss): `[url, drawn]` pairs. */
export const crestsDrawn = (crests: readonly (readonly [url: string | undefined, drawn: string | undefined])[]) => crests.every(([url, drawn]) => !url || drawn !== undefined);

export const CARD_CACHE_HEADERS: Record<CardCache, { "Cache-Control": string }> = {
  final: { "Cache-Control": "public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800" },
  live: { "Cache-Control": "public, max-age=3600, s-maxage=259200, stale-while-revalidate=604800" },
  brief: { "Cache-Control": "public, max-age=300, s-maxage=300" },
};

/** A card address that names nothing (an unknown language, league, club, game or round): a day at the CDN, nothing drawn. */
export const CARD_NOT_FOUND_HEADERS = { "Cache-Control": "public, max-age=3600, s-maxage=86400" } as const;

/** The 404 of a card address that names nothing: no body, nothing read or drawn after the check that found it. */
export const cardNotFound = () => new Response(null, { status: 404, headers: CARD_NOT_FOUND_HEADERS });

/**
 * The tag of a league's card snapshots (src/lib/cardSnapshot.ts). Never
 * expired by the refresh job or a publication (src/lib/refreshRun.ts): new
 * results reach a card when its snapshot is taken again, within a day.
 */
export const cardTag = (code: string) => `card:${code}`;

/**
 * Where a card reads the site's own crests from over HTTP: this deployment's
 * address, then the site's. The files are public/'s, served by the CDN
 * without a function. (A preview deployment's own address may ask visitors to
 * sign in; the site's has the same crest unless it's new in that preview.)
 */
export function ownCrestOrigins(env: Record<string, string | undefined> = process.env): string[] {
  const hosts = [env.VERCEL_ENV === "production" ? undefined : env.VERCEL_URL, env.VERCEL_PROJECT_PRODUCTION_URL];
  return [...new Set([...hosts.flatMap((host) => (host ? [`https://${host}`] : [])), SITE_URL])];
}
