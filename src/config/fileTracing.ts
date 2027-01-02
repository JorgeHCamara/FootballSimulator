/*
 * The files each server function reads from disk at run time, for
 * next.config.ts's outputFileTracingIncludes. Next's own tracing can't see
 * them all (some paths are built at run time), so they're listed here, entry
 * by entry: until this file, the crests, the history and the snapshots went
 * into every function (a key such as "/*\/*" matches every route, robots.txt
 * included: keys are matched anywhere in the entry's name). Turbopack's own
 * tracing finds most of them besides; these keep them there if it stops.
 *
 * Who reads what (src/lib/fileTracing.test.ts follows every route's imports
 * to these readers and fails when a route reads a group it isn't given):
 * - history: src/lib/winnersData.ts (Past Winners);
 * - snapshots: src/lib/oddsReports.ts (odds reports, the projected table's
 *   history, chance pages, the sitemap);
 * - xg: src/lib/xgStore.ts and src/lib/impactCache.ts (every league model
 *   with xG in its ratings);
 * - cards: src/lib/cardFonts.ts and src/lib/cardCrests.ts (fonts and offline PNGs).
 * - barlow: condensed type shared by homepage, My World, match and Fan Leagues cards.
 * - homeArt: the homepage hero, also used in its share image.
 * - careerArt: the player in the stadium tunnel.
 * - worldArt: the city and stadium from the My World tile.
 * - unitedArt: the two terraces in the Manchester United poll preview.
 * - matchArt: the match programme's printed terraces.
 * - fanArt, fanLeader and fanBadges: the stand, chant leader and extra Fan Leagues badges.
 *
 * The snapshots and the xG are the deployment's own copy: the running site
 * reads the published ones from the repository (src/lib/publishedData.ts) and
 * these when it can't, or when they're the newer.
 *
 * Only card routes carry the offline PNG export. Browser assets stay on the CDN.
 */

export const TRACED_FILES = {
  squads: ["./public/career/career.*.txt"],
  leagueTables: ["./src/data/history.json"],
  history: ["./src/data/history/**/*"],
  // The cup and continental titles of the club pages' honours block (issue #244).
  honours: ["./src/data/honours/**/*"],
  snapshots: ["./src/data/snapshots/**/*"],
  xg: ["./src/data/xg/**/*"],
  cards: ["./src/assets/fonts/**/*", "./src/assets/card-badges/*.png"],
  barlow: ["./src/assets/type/barlow-condensed-card.woff"],
  homeArt: ["./public/volley.webp"],
  careerArt: ["./public/career-cover.webp"],
  worldArt: ["./public/mode-world.webp"],
  brazilArt: ["./public/battles/brazil-legends.webp"],
  battleArt: ["./public/battles/clasico.webp"],
  matchupArt: ["./public/battles/germany-legends.webp", "./public/battles/spain-legends.webp", "./public/battles/terraces/*.webp"],
  unitedArt: ["./public/battles/united-down.webp", "./public/battles/united-up.webp"],
  matchArt: ["./src/assets/match-terraces.webp"],
  fanArt: ["./src/assets/fan-stand.webp"],
  fanLeader: ["./src/assets/fan-leader.webp"],
  fanBadges: ["./public/fan-badges/*.webp"],
} as const;

/** Files no function carries, though a function's code names their folder: the site's own crests (see above). */
export const NEVER_TRACED = ["./public/crests/**/*", "./public/badges/**/*"] as const;

export type TracedGroup = keyof typeof TRACED_FILES;

/**
 * Each server entry, as Turbopack names it (its route under src/app, then
 * "/page" for a page or "/route" for a route handler, a card image or a
 * sitemap piece), and the groups of files it reads. Entries not listed read none.
 */
export const ROUTE_FILES: Record<string, readonly TracedGroup[]> = {
  "/[locale]/fan-leagues/opengraph-image/route": ["barlow", "fanArt", "fanLeader"],
  "/[locale]/fan-leagues/club/[clubId]/opengraph-image/route": ["cards", "barlow", "fanArt", "fanBadges"],
  "/[locale]/polls/page": [],
  "/[locale]/polls/opengraph-image/route": ["cards"],
  "/[locale]/polls/share/[id]/page": [],
  "/[locale]/polls/share/[id]/opengraph-image/route": ["cards", "barlow", "unitedArt"],
  "/[locale]/head-to-head/page": [],
  "/[locale]/head-to-head/[id]/page": [],
  "/[locale]/head-to-head/[id]/opengraph-image/route": ["cards", "barlow", "brazilArt", "matchupArt"],
  "/[locale]/head-to-head/opengraph-image/route": ["barlow", "brazilArt", "battleArt"],
  "/[locale]/page": ["snapshots", "xg"],
  "/[locale]/opengraph-image/route": ["barlow", "homeArt"],
  "/api/hero/[locale]/[slug]/route": ["snapshots", "xg"],
  "/api/next-round/[locale]/[slug]/route": ["snapshots", "xg"],
  // The home page's "Simulate rest of season" pack: its league's data (with xG) and outlook, as the home page reads them.
  "/api/home-sim/[code]/route": ["snapshots", "xg"],
  "/[locale]/quiz/page": ["xg"],
  // My World (issue #179): the page (static) hashes the history for its link; the two static files carry the data.
  "/[locale]/my-world/page": ["history", "xg"],
  "/[locale]/career/opengraph-image/route": ["barlow", "careerArt"],
  "/[locale]/my-world/opengraph-image/route": ["barlow", "worldArt"],
  "/data/my-world/winners.json/route": ["history"],
  "/data/my-world/start.json/route": ["xg", "history", "honours", "leagueTables", "squads"],
  "/[locale]/odds/page": ["snapshots", "xg"],
  "/[locale]/[league]/page": ["history", "snapshots", "xg"],
  "/[locale]/[league]/past-winners/page": ["history"],
  // Its card (issue #180): drawn at build time, one per Past Winners page (the history files say which).
  "/[locale]/[league]/past-winners/opengraph-image/route": ["history"],
  "/[locale]/[league]/odds/page": ["snapshots", "xg"],
  "/[locale]/[league]/odds/opengraph-image/route": ["cards", "snapshots", "xg"],
  "/[locale]/[league]/odds/[round]/page": ["snapshots", "xg"],
  "/[locale]/[league]/odds/[round]/opengraph-image/route": ["cards", "snapshots", "xg"],
  "/[locale]/[league]/odds/[round]/movers-image/route": ["cards", "snapshots", "xg"],
  // The club page's honours (issue #235) are counted from the history files.
  "/[locale]/[league]/team/[teamSlug]/page": ["history", "honours", "snapshots", "xg"],
  "/[locale]/[league]/team/[teamSlug]/chances/[outcome]/page": ["snapshots", "xg"],
  "/[locale]/[league]/team/[teamSlug]/opengraph-image/route": ["cards", "snapshots", "xg"],
  "/[locale]/[league]/match/[matchSlug]/page": ["xg"],
  // Choice D (src/lib/settledCdn.ts): the same page, rendered on request for old finished games.
  "/[locale]/[league]/settled-match/[matchSlug]/page": ["xg"],
  "/[locale]/[league]/match/[matchSlug]/impact/route": ["xg"],
  "/[locale]/[league]/match/[matchSlug]/opengraph-image/route": ["cards", "barlow", "matchArt", "xg"],
  "/[locale]/[league]/share/[code]/page": ["xg"],
  "/[locale]/[league]/share/[code]/opengraph-image/route": ["cards", "xg"],
  // My World's result card (issue #180): drawn from its link alone, with the fonts; its page reads nothing (Next
  // imports the card into the page's metadata, so the page is listed too, for the fonts to be left out of it).
  "/[locale]/my-world/card/[code]/page": [],
  "/[locale]/my-world/card/[code]/opengraph-image/route": ["cards"],
  "/api/revalidate/leagues/route": ["xg"],
  "/sitemaps/sitemap/[__metadata_id__]/route": ["history", "snapshots", "xg"],
};

/**
 * An entry's key. Turbopack matches a key anywhere in the entry's name, so
 * the full name (brackets escaped), ending in "/page" or "/route", matches
 * that entry alone: "/[locale]/[league]/page" isn't part of any other name.
 */
export const routeGlob = (entry: string) => entry.replace(/[[\]]/g, "\\$&");

/** outputFileTracingIncludes: every listed entry's key with its files. */
export function tracingIncludes(): Record<string, string[]> {
  return Object.fromEntries(Object.entries(ROUTE_FILES).map(([entry, groups]) => [routeGlob(entry), groups.flatMap((g) => [...TRACED_FILES[g]])]));
}

/**
 * outputFileTracingExcludes: the site's own crests out of every listed entry
 * (NEVER_TRACED), and the card files (fonts and PNGs) out of every listed entry that
 * doesn't draw a card. A page imports its own card's module for the card's
 * size and alt text in its metadata, so Turbopack's tracing finds the card's
 * file reads in the page too; the page never draws it. My World start only
 * reads published xG, but the shared reader also traces odds snapshots.
 */
export function tracingExcludes(): Record<string, string[]> {
  const excludes: Record<string, string[]> = Object.fromEntries(Object.entries(ROUTE_FILES).map(([entry, groups]) => [routeGlob(entry), [...NEVER_TRACED, ...(entry === "/data/my-world/start.json/route" ? TRACED_FILES.snapshots : []), ...(groups.includes("cards") ? [] : TRACED_FILES.cards)]]));
  // Pages without their own preview inherit the homepage image metadata.
  // Only image routes need the renderer's assets, including on otherwise unlisted pages.
  excludes["/**/page"] = [...TRACED_FILES.cards, ...TRACED_FILES.barlow, ...TRACED_FILES.homeArt, ...TRACED_FILES.careerArt, ...TRACED_FILES.worldArt, ...TRACED_FILES.battleArt, ...TRACED_FILES.unitedArt, ...TRACED_FILES.matchArt, ...TRACED_FILES.fanArt, ...TRACED_FILES.fanLeader, ...TRACED_FILES.fanBadges];
  excludes["/**/page"].push(...TRACED_FILES.brazilArt, ...TRACED_FILES.matchupArt);
  return excludes;
}
