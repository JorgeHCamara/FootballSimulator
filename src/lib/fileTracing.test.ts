import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, posix, resolve } from "node:path";
import { describe, it } from "node:test";
import { NEVER_TRACED, ROUTE_FILES, routeGlob, TRACED_FILES, tracingExcludes, tracingIncludes, type TracedGroup } from "../config/fileTracing.ts";

/*
 * The files a server function reads at run time must be traced into it
 * (src/config/fileTracing.ts): follows every route's imports to the modules
 * that read them and checks the route is given those files, so a new reader
 * (or a route that starts using one) can't ship without them.
 */

const root = resolve(import.meta.dirname, "../..");

/** The modules that read files from disk, and which group they read. */
const READERS: Record<string, TracedGroup[]> = {
  "src/lib/myWorldStart.ts": ["squads"],
  "src/lib/clubHistory.ts": ["leagueTables", "history", "honours"],
  "src/lib/winnersData.ts": ["history"],
  "src/lib/oddsReports.ts": ["snapshots"],
  "src/lib/xgStore.ts": ["xg"],
  "src/lib/cardFonts.ts": ["cards"],
  "src/lib/barlowCard.ts": ["barlow"],
  "src/lib/unitedPollCard.tsx": ["unitedArt"],
  "src/lib/battleCover.tsx": ["brazilArt", "battleArt"],
  "src/lib/battleCard.tsx": ["brazilArt", "matchupArt"],
  "src/lib/fanPoster.tsx": ["fanArt"],
  "src/lib/fanCover.tsx": ["fanLeader"],
  "src/lib/outlinedCrest.ts": ["cards"],
  "src/app/[locale]/fan-leagues/renderFanCard.tsx": ["fanBadges"],
};

// Explicit type-only imports (e.g. LeagueData) do not pull server readers into a route.
const importsOf = new Map<string, string[]>();
function imports(file: string): string[] {
  let found = importsOf.get(file);
  if (found) return found;
  const source = readFileSync(join(root, file), "utf8");
  found = [];
  for (const m of source.matchAll(/(?:import|export)\s(?!type\s)[^"']*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
    const spec = (m[1] ?? m[2])!;
    if (!spec.startsWith(".")) continue;
    const target = posix.join(posix.dirname(file), spec);
    if (existsSync(join(root, target)) && statSync(join(root, target)).isFile()) found.push(target);
  }
  importsOf.set(file, found);
  return found;
}

function groupsRead(entry: string): Set<TracedGroup> {
  const seen = new Set([entry]);
  const stack = [entry];
  const groups = new Set<TracedGroup>();
  while (stack.length) {
    const file = stack.pop()!;
    for (const group of READERS[file] ?? []) groups.add(group);
    for (const next of imports(file)) if (!seen.has(next)) (seen.add(next), stack.push(next));
  }
  return groups;
}

const walk = (dir: string): string[] => readdirSync(join(root, dir)).flatMap((name) => (statSync(join(root, dir, name)).isDirectory() ? walk(posix.join(dir, name)) : [posix.join(dir, name)]));
/** Every server entry under src/app, as Turbopack names it ("/[locale]/[league]/page", "/sitemap.xml/route"), and its file. */
const entries = walk("src/app")
  .filter((f) => /\/(page|route|opengraph-image|twitter-image)\.tsx?$/.test(f) || /^src\/app\/(sitemap|robots|manifest)\.ts$/.test(f) || /^src\/app\/.+\/sitemap\.ts$/.test(f))
  .map((file) => {
    const inApp = file.slice("src/app".length).replace(/\.tsx?$/, "");
    const name = /\/page$/.test(inApp)
      ? inApp
      : /\/route$/.test(inApp)
        ? inApp
        : /^\/(sitemap|robots|manifest)$/.test(inApp)
          ? `${inApp}.${{ "/sitemap": "xml", "/robots": "txt", "/manifest": "webmanifest" }[inApp]}/route`
          : /.\/sitemap$/.test(inApp)
            ? // A sitemap in pieces (generateSitemaps): "/sitemaps/sitemap/[__metadata_id__]/route".
              `${inApp}/[__metadata_id__]/route`
            : `${inApp}/route`;
    return { file, route: name };
  });

// Turbopack matches a key anywhere in the entry's name; Next's picomatch with `contains` does the same.
const picomatch = createRequire(import.meta.url)("next/dist/compiled/picomatch") as (glob: string, options: object) => (path: string) => boolean;
const matches = (glob: string, route: string) => picomatch(glob, { dot: true, contains: true })(route);

describe("files traced into the server functions", () => {
  it("every route that reads files from disk is given them", () => {
    for (const { file, route } of entries) {
      const needed = [...groupsRead(file)].sort();
      const given = [...(ROUTE_FILES[route] ?? [])];
      for (const group of needed) assert.ok(given.includes(group), `${route} (${file}) reads ${group} but isn't given it`);
    }
  });

  it("each key matches its own route and no other, as Next matches them", () => {
    for (const route of Object.keys(ROUTE_FILES)) {
      assert.ok(entries.some((e) => e.route === route), `${route}: no such route`);
      const hit = entries.filter((e) => matches(routeGlob(route), e.route)).map((e) => e.route);
      assert.deepEqual([...new Set(hit)], [route], `${routeGlob(route)} matches ${hit.join(", ")}`);
    }
  });

  it("only the individual poll previews use the United stadium artwork", () => {
    const routes = Object.keys(ROUTE_FILES).filter(route => ROUTE_FILES[route]!.includes("unitedArt"));
    assert.deepEqual(routes, ["/[locale]/polls/share/[id]/opengraph-image/route"]);
    assert.deepEqual(ROUTE_FILES["/[locale]/polls/opengraph-image/route"], ["cards"]);
  });

  it("the Head-to-Head cover only ships with its own artwork", () => {
    const route = "/[locale]/head-to-head/opengraph-image/route";
    assert.deepEqual(Object.keys(ROUTE_FILES).filter(key => ROUTE_FILES[key]!.includes("battleArt")), [route]);
    assert.deepEqual(tracingIncludes()[routeGlob(route)], [...TRACED_FILES.barlow, ...TRACED_FILES.brazilArt, ...TRACED_FILES.battleArt]);
  });

  it("homepage and competition cards get fonts while legal pages and robots get nothing", () => {
    const includes = tracingIncludes();
    assert.deepEqual(includes[routeGlob("/[locale]/opengraph-image/route")], TRACED_FILES.cards);
    assert.deepEqual(includes[routeGlob("/[locale]/[league]/opengraph-image/route")], TRACED_FILES.cards);
    for (const route of ["/robots.txt/route", "/[locale]/about/page", "/[locale]/privacy/page", "/[locale]/contact/page"]) {
      assert.deepEqual(Object.keys(includes).filter((glob) => matches(glob, route)), [], route);
    }
    // The fonts only where a card is drawn.
    const withCards = Object.entries(ROUTE_FILES).filter(([, groups]) => groups.includes("cards")).map(([route]) => route);
    assert.ok(withCards.every((route) => /(opengraph-image|twitter-image|movers-image)\/route$/.test(route)));
  });

  it("only card routes carry fonts and share badges, no route carries browser badges", () => {
    const excludes = tracingExcludes();
    for (const [route, groups] of Object.entries(ROUTE_FILES)) {
      const excluded = excludes[routeGlob(route)] ?? [];
      // Card images read from src/assets. Public assets stay out of the traces.
      for (const files of NEVER_TRACED) assert.ok(excluded.includes(files), `${route} carries ${files}`);
      assert.equal(TRACED_FILES.cards.every((files) => excluded.includes(files)), !groups.includes("cards"), `${route}: the fonts`);
    }
    assert.ok(!Object.values(tracingIncludes()).flat().some((files) => files.includes("public/crests")), "no route is given the crests");
    // Every route that draws a card is listed, so its card assets are included.
    for (const { route, file } of entries) if (groupsRead(file).has("cards") && !/\/page$/.test(route)) assert.ok(ROUTE_FILES[route]?.includes("cards"), `${route} draws a card`);
  });
});
