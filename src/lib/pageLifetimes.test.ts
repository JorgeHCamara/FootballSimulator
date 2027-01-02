import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { LONG_SAFETY_NET_SECONDS, SAFETY_NET_SECONDS, safetyNetSeconds } from "./costChoices.ts";
import { KEPT_BERTHS_SECONDS, PENDING_BERTHS_SECONDS } from "./berthData.ts";
import { leagueDataKeepSeconds } from "./leagueData.ts";
import { ARCHIVE_KEEP_SECONDS } from "./oddsArchive.ts";
import { publishedKeepSeconds } from "./publishedData.ts";
import { quizKeepSeconds } from "./quizPage.ts";
import { SETTLED_MATCH_KEEP_SECONDS } from "./settledMatch.ts";
import { matchDayClockEntry, settledKeepSeconds } from "./matchPreview.ts";

/*
 * What each page's lifetime is made of (#219). Next gives a page the shortest `revalidate` of the entries it reads
 * during its render (unstable_cache, fetch), capped by its own `export const revalidate`, so one short entry on a path
 * the page reads rebuilds it, and rewrites it in the ISR store, long before its export (the Brasileirão's league, club,
 * chances and match pages were STALE at an hour or three because the berths read the cup's hourly draw). Two pins:
 *
 * 1. Each route's export is no longer than the shortest entry it reads on its normal path, with the refresh job on
 *    (REVALIDATE_TOKEN set, as in production): fresh data comes in through tag expiry, not through a short clock.
 * 2. Every `revalidate` in the source is listed here with what it is for. A new or changed clock fails this test until
 *    someone decides, here, whether the pages that read it may keep a clock shorter than their export.
 */
const SRC = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => readFileSync(join(SRC, path), "utf8");
const exportOf = (page: string) => Number(/export const revalidate = (\d+);/.exec(read(`app/${page}`))?.[1]);

/** The deployment's settings with the refresh job on: what production runs with. */
const WITH_JOB = { REVALIDATE_TOKEN: "set" };

describe("every page's export is what the entries it reads allow, with the refresh job on", () => {
  const net = safetyNetSeconds(WITH_JOB);
  const leagueData = leagueDataKeepSeconds(WITH_JOB);
  const published = publishedKeepSeconds(WITH_JOB);

  it("the net and the entries kept by it are a day", () => {
    assert.equal(net, LONG_SAFETY_NET_SECONDS);
    assert.equal(leagueData, LONG_SAFETY_NET_SECONDS);
    assert.equal(published, LONG_SAFETY_NET_SECONDS);
    assert.equal(KEPT_BERTHS_SECONDS, LONG_SAFETY_NET_SECONDS);
  });

  it("league, club, odds and quiz pages: a day, and nothing they normally read is shorter", () => {
    const pages = [
      "[locale]/[league]/page.tsx",
      "[locale]/[league]/team/[teamSlug]/page.tsx",
      "[locale]/[league]/odds/page.tsx",
      "[locale]/odds/page.tsx",
      "[locale]/quiz/page.tsx",
    ];
    // Their shortest entries: the league's data, the outlook marker (the net), the published snapshots and xG, the kept
    // berths (a complete copy; a pending one, ten minutes, is only for a render that couldn't find them: it retries).
    const shortest = Math.min(leagueData, net, published, KEPT_BERTHS_SECONDS);
    for (const page of pages) assert.ok(exportOf(page) <= shortest, `${page}: ${exportOf(page)} against ${shortest}`);
    for (const page of pages) assert.equal(exportOf(page), LONG_SAFETY_NET_SECONDS, page);
    assert.ok(PENDING_BERTHS_SECONDS < LONG_SAFETY_NET_SECONDS, "the pending copy is the one deliberate short clock, and it is rare (berthData.ts)");
  });

  it("the quiz page runs to the UTC day's end, not six hours (#219)", () => {
    assert.equal(quizKeepSeconds(new Date("2026-11-11T08:00:00Z"), net), 16 * 3600 + 60);
    assert.ok(quizKeepSeconds(new Date("2026-11-11T00:00:00Z"), net) > SAFETY_NET_SECONDS);
  });

  it("match pages: a settled game's record is its 30 days; a final score is kept the net; the pre-match clock ends at match day (#219)", () => {
    assert.equal(exportOf("[locale]/[league]/match/[matchSlug]/page.tsx"), SETTLED_MATCH_KEEP_SECONDS);
    assert.equal(settledKeepSeconds(net), net);
    const kickoff = "2026-11-15T15:00:00Z";
    const entry = matchDayClockEntry("PL", kickoff, Date.parse("2026-11-14T20:00:00Z"), net);
    assert.equal(entry?.seconds, 13 * 3600, "exactly until match day starts, not six hours at a time");
  });

  it("a club's chance pages and the round reports keep no ISR clock: rendered on request, kept by the CDN (#290, choice F)", () => {
    for (const page of ["[locale]/[league]/team/[teamSlug]/chances/[outcome]/page.tsx", "[locale]/[league]/odds/[round]/page.tsx"]) {
      assert.ok(Number.isNaN(exportOf(page)), `${page}: no revalidate export`);
      assert.match(read(`app/${page}`), /^export const dynamic = "force-dynamic";$/m, page);
    }
    // What a past round reads is still kept in the data cache for the archive's 30 days.
    assert.equal(ARCHIVE_KEEP_SECONDS, 2_592_000);
  });

  it("the Brasileirão's berths read the cup's draw and the Libertadores' data untracked, so they set no clock and carry no tag of the page (#219)", () => {
    const source = read("lib/berthData.ts");
    // Every read of those two competitions goes through readFor, which runs outside the render's work-unit store.
    assert.match(source, /export const readFor = <T,>\(build: boolean, read: \(\) => Promise<T>, fill = false\): Promise<T> => untracked\(/);
    assert.equal([...source.matchAll(/getCupDraw\(/g)].length, 1, "one read of the cup's draw, in sources()");
    assert.match(source, /readFor\(build, \(\) => getCupDraw\(cup\), fill\)/);
    assert.match(source, /readFor\(build, \(\) => getLeagueData\(lib\), fill\)/);
    // The competition's own page (warmBerths) reads the Brasileirão's data to keep the berths: not a tag of that page.
    assert.match(source, /return untracked\(async \(\) => \{\s+const warmed/);
  });

  it("the home page keeps its own hourly clock and reads its leagues untracked", () => {
    assert.equal(exportOf("[locale]/page.tsx"), 3600);
    assert.match(read("app/[locale]/page.tsx"), /await untracked\(\(\) =>/);
  });
});

/**
 * Every `revalidate` in the source and what it is for. `pages`: a page reads it on its normal path, so it must be at
 * least that page's export (the tests above); the rest are routes' own clocks, entries only a cup's page reads, or
 * fallbacks that are meant to be short.
 */
const CLOCKS: Record<string, string[]> = {
  // Pages' own literals (the first two tests above).
  "app/[locale]/[league]/match/[matchSlug]/page.tsx": ["2592000"],
  "app/[locale]/[league]/odds/page.tsx": ["86400"],
  "app/[locale]/catarinense/page.tsx": ["false"],
  "app/[locale]/alagoano/page.tsx": ["false"],
  "app/[locale]/paranaense/page.tsx": ["false"],
  "app/[locale]/baiano/page.tsx": ["false"],
  "app/[locale]/cearense/page.tsx": ["false"],
  "app/[locale]/goiano/page.tsx": ["false"],
  "app/[locale]/pernambucano/page.tsx": ["false"],
  "app/[locale]/carioca/page.tsx": ["false"],
  "app/[locale]/gaucho/page.tsx": ["false"],
  "app/[locale]/mineiro/page.tsx": ["false"],
  "app/[locale]/paulista/page.tsx": ["false"],
  "app/[locale]/[league]/page.tsx": ["86400"],
  "app/[locale]/[league]/team/[teamSlug]/page.tsx": ["86400"],
  "app/[locale]/odds/page.tsx": ["86400"],
  // Home and shared Fan Leagues highlights refresh hourly. Invitations alone retry after a minute.
  "app/[locale]/page.tsx": ["3600", "3600", "60"],
  "app/[locale]/quiz/page.tsx": ["86400"],
  // Routes' own clocks: their data, not a page's lifetime.
  "app/[locale]/[league]/match/[matchSlug]/impact/route.ts": ["IMPACT_KEEP_SECONDS"],
  "app/api/home-sim/[code]/route.ts": ["3600"],
  "app/data/my-world/start.json/route.ts": ["21600"],
  "app/sitemaps/sitemap.ts": ["86400"],
  // The data entries. leagueData: the league's kept data (the net with the job on), and the football-data.org fallback's
  // fetch, an hour, which only runs when ESPN failed: a page built from it should look again soon.
  "lib/leagueData.ts": ["keepSeconds", "REVALIDATE_SECONDS", "leagueDataKeepSeconds()", "leagueDataKeepSeconds()"],
  "lib/publishedData.ts": ["keep"],
  // The home page's odds-card summaries (#238): kept as long as the shorter of the league's data and snapshots they summarise, and tagged with both.
  "lib/leagueSummary.ts": ["seconds"],
  "lib/oddsPage.ts": ["leagueDataKeepSeconds()"],
  "lib/oddsArchive.ts": ["ARCHIVE_KEEP_SECONDS"],
  "lib/settledMatch.ts": ["SETTLED_MATCH_KEEP_SECONDS"],
  "lib/myWorldStart.ts": ["leagueDataKeepSeconds()"],
  // The cup's draw: a day with the job on (it expires the cup's tag when the draw or a result changes, refreshCups, #241),
  // an hour without (cupKeepSeconds); the Brasileirão's berths read it untracked (the test above).
  "lib/cupData.ts": ["cupKeepSeconds()", "cupKeepSeconds()"],
  // A club page that missed another competition's game (its kept data not cached yet, a decided fixed tie not in the
  // kept draw): an hour instead of a day, the deliberate retry (#273, CLUB_RETRY_SECONDS).
  "lib/clubPage.ts": ["CLUB_RETRY_SECONDS"],
  // The berths: a day (complete) or ten minutes (pending, the deliberate retry).
  "lib/berthData.ts": ["seconds", "seconds"],
  // Match pages: the final score at the net, the pre-match clock to match day, the index window's clock, a far game's own clock (#222).
  "lib/matchPreview.ts": ["settledKeepSeconds()", "clock.seconds", "clock.seconds"],
  "lib/matchView.ts": ["Math.max(60"],
  // The quiz's day clock: the UTC day's end, no longer than the net.
  "lib/quizPage.ts": ["quizKeepSeconds(now)"],
  // Cards and route headers (CDN lifetimes, not pages').
  // Settled match pages' CDN-only header (#222, choice D): the stale window of the Cache-Control it sets.
  "lib/settledCdn.ts": ["${SETTLED_CDN_STALE_SECONDS", "${SETTLED_CDN_STALE_SECONDS"],
  // A club's chance pages' and the round reports' CDN-only headers (#290, choice F): the stale window it sets.
  "lib/noindexCdn.ts": ["${stale", "${stale"],
  "lib/cardSnapshot.ts": ["CARD_SNAPSHOT_KEEP_SECONDS"],
  "lib/cardCache.ts": ['604800"', '604800"'],
  "lib/impactCache.ts": ["604800`", '86400"', "${clamp(untilNear"],
  "lib/nextRoundRoute.ts": ['86400"'],
  "app/api/hero/[locale]/[slug]/route.ts": ['3600"'], // Stale window for the homepage league switcher.
  // Signatures, not clocks.
  "lib/espn.ts": ["number): Promise<EspnGameState | null> {"],
  "lib/sharedOutlook.ts": ["number | false = false): Promise<T> {"],
};

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sources(path);
    return /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [path] : [];
  });
}

describe("every revalidate clock in the source is accounted for (#219)", () => {
  it("none is added or changed without being listed here, with what it is for", () => {
    const found: Record<string, string[]> = {};
    for (const file of sources(SRC)) {
      const text = readFileSync(file, "utf8");
      const clocks = [...text.matchAll(/\brevalidate(?::|\s*=)\s*([^,};\n]+)/g)].map((m) => m[1]!.trim());
      if (clocks.length) found[relative(SRC, file).replaceAll("\\", "/")] = clocks;
    }
    assert.deepEqual(found, CLOCKS);
  });
});

/*
 * An unchanged rebuild writes nothing (#219): Vercel skips the ISR write when a rebuilt page is byte-identical, so a
 * render must not put the time, a random number or an id of its own into the output. The Monte Carlo is seeded, so
 * the same data gives the same chances (twice below); everything else on a server render that reads the clock is
 * listed here with why it doesn't change the output of an unchanged rebuild.
 */
const CLOCK_READS: Record<string, string> = {
  // The UTC hour only keys the Fan Leagues cache. The client formats times from actual event timestamps.
  "app/[locale]/page.tsx": "Date.now",
  // The next-season banner: shown until the new season starts, a fixed date in the data, so it flips once.
  "app/[locale]/[league]/page.tsx": "Date.now",
  // The quiz's day: the UTC date, the same all day, and the page is rebuilt at its end by design.
  "app/[locale]/quiz/page.tsx": "new Date()",
  // The footer's year (passed to the client footer): changes once a year.
  "app/[locale]/layout.tsx": "new Date()",
};

describe("an unchanged rebuild gives identical output (#219)", () => {
  it("no server-rendered file reads the clock or a random number unless it is listed here", () => {
    const found: Record<string, string> = {};
    for (const dir of ["app", "components"]) {
      for (const file of sources(join(SRC, dir))) {
        const text = readFileSync(file, "utf8");
        if (/^\s*["']use client["']/m.test(text) || /[/\\]route\.ts$/.test(file)) continue;
        const hit = /Math\.random|randomUUID|Date\.now|new Date\(\)/.exec(text);
        if (hit) found[relative(SRC, file).replaceAll("\\", "/")] = hit[0];
      }
    }
    assert.deepEqual(found, CLOCK_READS);
  });

  it("the same data and seed give the same chances, run twice", async () => {
    const { runMonteCarlo } = await import("../engine/montecarlo.ts");
    const { buildLeagueModel } = await import("../engine/ratings.ts");
    const teams = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `Club ${i + 1}`, shortName: `C${i + 1}`, tla: `C${i + 1}` }));
    const fixtures = teams.flatMap((h) => teams.filter((a) => a.id !== h.id).map((a) => ({ id: h.id * 10 + a.id, homeId: h.id, awayId: a.id, matchday: 1, utcDate: "2026-12-01T15:00:00Z" })));
    const run = () => JSON.stringify(runMonteCarlo({ teams, fixtures, fixed: {}, model: buildLeagueModel(teams, [], {}), standings: { tiebreakers: [], fallbackOrder: teams.map((t) => t.id) }, iterations: 200, seed: 7 } as never));
    assert.equal(run(), run());
  });
});
