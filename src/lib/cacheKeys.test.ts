import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, it } from "node:test";
import { getLeagueByCode } from "../config/leagues.ts";
import { settledKey as settledRecordKey } from "./settledMatch.ts";

/*
 * Next's unstable_cache keys an entry by its callback's compiled source as
 * well as its key parts, and a module used by both the pages and a route
 * handler (a card, the impact answer, a sitemap piece) is compiled twice, with
 * different minified names: unless the callback is keyedByParts
 * (src/lib/dataCacheKey.ts), the two bundles read and write two entries for
 * the same data (a card used to download a league's season and run its
 * 10,000 seasons again, the impact answer to fetch a game's state again).
 * Follows every page's and every route handler's imports and checks each
 * data-cache entry in a module both reach is keyedByParts.
 */

const root = resolve(dirname(new URL(import.meta.url).pathname), "../..");

const importsOf = new Map<string, string[]>();
function imports(file: string): string[] {
  let found = importsOf.get(file);
  if (found) return found;
  const source = readFileSync(join(root, file), "utf8");
  found = [];
  for (const m of source.matchAll(/(?:import|export)\s[^"']*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
    const spec = (m[1] ?? m[2])!;
    if (!spec.startsWith(".")) continue;
    const target = relative(root, resolve(join(root, dirname(file)), spec));
    if (existsSync(join(root, target)) && statSync(join(root, target)).isFile()) found.push(target);
  }
  importsOf.set(file, found);
  return found;
}

function reachable(entries: readonly string[]): Set<string> {
  const seen = new Set(entries);
  const stack = [...entries];
  while (stack.length) for (const next of imports(stack.pop()!)) if (!seen.has(next)) (seen.add(next), stack.push(next));
  return seen;
}

const walk = (dir: string): string[] => readdirSync(join(root, dir)).flatMap((name) => (statSync(join(root, dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const app = walk("src/app").filter((f) => /\.tsx?$/.test(f));
/** The pages' bundle: pages and layouts. */
const pages = reachable(app.filter((f) => /\/(page|layout|not-found)\.tsx?$/.test(f)));
/** The route handlers' bundle: routes, card images and the metadata routes (sitemaps, robots, manifest). */
const routes = reachable(app.filter((f) => /\/(route|opengraph-image)\.tsx?$/.test(f) || /^src\/app\/(sitemap|robots|manifest)\.ts$/.test(f) || /\/sitemap\.ts$/.test(f)));
const shared = [...pages].filter((f) => routes.has(f) && f.startsWith("src/lib/")).sort();

/**
 * Modules both bundles import, whose data-cache entries only the pages call:
 * the route handlers import other exports of theirs (the refresh job's
 * settledFactsChanged and matchSettledTag), and the built
 * route bundles carry no copy of these entries. Left as they are: re-keying
 * them would only work them out once more (a settled match's record is kept
 * 30 days). A route that starts calling one must key it by its parts first.
 */
const PAGE_ONLY_ENTRIES = new Set(["src/lib/settledMatch.ts"]);

/** Each `unstable_cache(` call in a module, and whether its callback is keyedByParts. */
const cacheCalls = (file: string) => [...readFileSync(join(root, file), "utf8").matchAll(/unstable_cache\(\s*(keyedByParts\()?/g)].map((m) => Boolean(m[1]));

describe("data-cache entries shared by the pages and the route handlers", () => {
  it("finds the modules both bundles use (the league's data, its run, the match day's state…)", () => {
    for (const file of ["src/lib/leagueData.ts", "src/lib/sharedOutlook.ts", "src/lib/publishedData.ts", "src/lib/seasonStore.ts", "src/lib/matchPreview.ts", "src/lib/oddsPage.ts"]) {
      assert.ok(shared.includes(file), `${file} is used by both the pages and a route handler`);
    }
  });

  it("keeps provider transports and offline importers outside all Next.js routes", () => {
    const code = [...reachable(app)].filter(path => /\.tsx?$/.test(path));
    const providers = code.filter(path => path.startsWith("scripts/seasons/") ||
      /(?:site|sports\.core)\.api\.espn\.com|api\.football-data\.org/.test(readFileSync(join(root, path), "utf8")));
    assert.deepEqual(providers, []);
  });

  it("keys every entry in them by its parts alone (keyedByParts), so both bundles read the same one", () => {
    const unkeyed = shared.filter((file) => !PAGE_ONLY_ENTRIES.has(file) && cacheCalls(file).some((keyed) => !keyed));
    assert.deepEqual(unkeyed, [], `unstable_cache without keyedByParts in a module both bundles use: ${unkeyed.join(", ")}`);
    assert.ok(shared.reduce((n, file) => n + cacheCalls(file).length, 0) >= 8, "the shared entries are found");
  });

  it("settled records stay separate from current results and historical publications", () => {
    const record = settledRecordKey(getLeagueByCode("PL")!, "arsenal-vs-chelsea-2026-11-08", { VERCEL_ENV: "production" });
    assert.notEqual(record[0], "stored-season");
    assert.notEqual(record[0], "season-archive");
  });
});
