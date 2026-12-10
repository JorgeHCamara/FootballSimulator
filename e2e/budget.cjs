// Page weight budget: a sample league, club, match, chance and odds report page's RSC payload and HTML stay under a
// budget. Every byte of them is written to Vercel's page cache on each regeneration and read back on
// each cache miss (ISR writes, ISR reads, Fast Origin Transfer), so a page that quietly grows (all of a
// namespace's messages sent to the browser, a dataset passed whole to a client component, an inline SVG
// repeated fifty times) costs on every page of its kind. Budgets are about 10% over what the pages weighed
// when they were set (2026-11-14, sample data); raise one only for something a visitor gets in return.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/budget.cjs

const assert = require("node:assert/strict");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

/**
 * Uncompressed bytes, the largest of EN, PT and ES. Before PR #114: league 141 KB RSC / 356 KB HTML, club
 * 171 / 314, match 97 / 173, chance 100 / 177. After it (2026-11-15): league 83 / 245, club 118 / 225, match
 * 58 / 114, league chance 60 / 114, club chance 56 / 107. When these budgets were set (2026-11-15, after the
 * footer, icons, club fixtures, chance race and projected history were drawn from compact data): league 63 /
 * 192, club 65 / 157, match 41 / 89, league chance 28 / 75, club chance 32 / 76.
 * Odds reports (one per league, round and language, the heaviest pages kept): before their table and movers
 * took short classes (2026-11-30) the latest 111 / 229, a past round 114 / 232; then 92 / 190 and 94 / 192.
 * The chance pages' were raised on 2026-11-30 for the new site-wide header (competitions search, nav pills),
 * footer (main competitions by region, every competition) and phones' tab bar: about 3 KB of HTML and 0.5 KB
 * of RSC on every page (drawn from compact lists and short classes), which these smallest pages had no room for.
 * The home page (the Matchday Hub, rebuilt every 30 minutes in three languages) came to 224-227 KB of HTML and
 * 95-96 KB of RSC; slimmed on 2026-11-30 (its rows drawn from compact lists, the sections below the fold drawn
 * once the page has loaded, the simulator's data fetched on the first press) to 117-119 / 51-52. Its budget is
 * the target it was slimmed to: 120 KB of HTML, and RSC cut in proportion.
 * Club pages (rebuilt in three languages, all of a league's, on each of its new results) came to 66-67 KB of
 * RSC and 159-162 KB of HTML; on 2026-12-01 their cards, chance tracks, finishing-positions chart and fixture
 * rows took short classes: 61-62 / 145-148, pixel for pixel the same page. Budget lowered to keep it there.
 * League pages got "{Competition} right now" on 2026-12-02 (issue #167: the season so far, how FootSimu models
 * it, the related competitions, three FAQ answers worked out from the data, in the page and its JSON-LD): their
 * RSC went from 66-67 KB to 72-73 KB (the HTML stays far under its budget). The RSC budget was raised to 74 KB
 * for it, the only budget changed.
 * On 2026-12-02 (issue #171) the league's chance pages were folded into the league page's Chances view: every
 * club's race for each outcome (the Premier League's title and relegation, ~35 rows) and their five FAQ answers,
 * in the server HTML. With the race rows on short classes (.race, src/app/globals.css) the league page went from
 * 71.6-73.0 KB to 83.8-85.6 KB of RSC and from 197.8-199.8 KB to 234.1-237.0 KB of HTML (uat → branch, sample build). Flagged in the PR, and raised to 88 KB
 * and 240 KB for it; the league chance page's own budget (33 KB / 88 KB) went with its page.
 * Issue #173 (2026-12-02) cut each race to its three likeliest clubs (every club's chance is in the simulator's
 * chances table, now linked to each club's chance pages): 79.8-81.6 KB of RSC and 215-218 KB of HTML. Lowered to
 * 83 KB and 221 KB.
 * Issue #222 (2026-12-06) made the footer and the header's logo link client components reading their words from
 * static data (src/config/siteChrome.ts), so their element trees left the RSC data: match 43.7-44.3 KB of RSC and
 * 95.0-96.3 KB of HTML became 36.4-37.0 and 86.7-87.9 (-16%, -9%), club chances 34.3-35.0 and 78.7-79.8 became
 * 27.0-27.6 and 70.3-71.4 (-21%, -11%). Every budget lowered by the same.
 * Issue #247 (2026-12-09): the home page's "Latest odds across the world" cards were drawn once the page had loaded,
 * so the server HTML held an empty grid (no cards for a crawler or a visitor without JavaScript). They are now in
 * the server HTML: the home page's HTML went from 108.7-110.4 KB to 115.4-117.6 KB (sample build, uat -> branch;
 * 21.3-21.9 KB to 21.8-22.5 KB gzipped) and its RSC data did not change (41.0-42.2 KB: the cards' tuples were
 * already in it). The home HTML budget was raised to 120 KB for it, the only budget changed.
 * Issue #254 (2026-12-10) made the club page tabbed (Overview, Fixtures, Projections, Honours & League) with a fixture
 * planner (W/D/L picks, filters, sort) and every tab's content in the server HTML. Its key games and finishing-position
 * charts are drawn by client components from compact data (no markup in the RSC data): club RSC 57.0-58.4 KB became
 * 55.1-56.9 KB, and its HTML 142.0-145.0 KB became 154.7-158.6 KB (+9%: the planner, the filters, a card and three
 * picks per game, the top-eight chart and round-by-round chart on the overview as well as in Projections). The club
 * HTML budget was raised to 162 KB for it, the only budget changed.
 * Issue #257 (2026-12-10) made the league page tabbed (Table, Projected, Rounds, Chances, Past Winners, Info & FAQ)
 * with every tab's content in the server HTML: the Past Winners tab (the ten latest seasons and the most titles, its
 * rows on short classes: .pw-*), the projected table's points chart and its climber and faller (.pj-bar*), and the
 * hero's first sentence. The intro, facts, steps and FAQ moved into the Info & FAQ tab. League RSC 71.1-72.9 KB became
 * 81.7-83.8 KB and its HTML 205.2-208.1 KB became 243.1-246.3 KB (34.8-35.7 KB to 39.9-41.1 KB gzipped; sample build,
 * uat -> branch). The league budgets were raised to 86 KB and 250 KB for it, the only budgets changed.
 * Issue #257, second pass (2026-12-10): the league page now follows the approved mockup: the Past Winners tab holds the
 * whole history (the owner's ask; packed by src/lib/winnersPack.ts, 15.7 KB of RSC for the Premier League, its rows
 * past the ten latest seasons drawn in the browser), a most-titles card and era chips; the Projected tab a points chart,
 * movers and a legend; the Info tab cards for the format, model, links and places. League RSC 81.7-83.8 KB became
 * 92.6-94.9 KB and its HTML 243.1-246.3 KB became 275.8-279.2 KB (45.3-46.6 KB gzipped; sample build). The league
 * budgets were raised to 97 KB and 286 KB for it, the only budgets changed.
 */
const BUDGETS = {
  home: { path: "/", rsc: 43_500, html: 120_000 },
  league: { path: "/premier-league", rsc: 97_000, html: 286_000 },
  club: { path: "club", rsc: 59_500, html: 162_000 },
  match: { path: "match", rsc: 38_000, html: 90_000 },
  clubChance: { path: "clubChance", rsc: 28_500, html: 73_500 },
  oddsLatest: { path: "/premier-league/odds", rsc: 89_500, html: 190_000 },
  oddsRound: { path: "oddsRound", rsc: 91_000, html: 192_000 },
  // My World (issue #179): its history and start data are static files of their own (src/app/data/my-world), read by the
  // browser when a world needs them; the page was 1.15 MB of HTML and 1.0 MB of RSC with them, 97-99 / 58-60 KB without.
  // Issue #258: its cups' views (CupRounds, CupChampion) share the cup page's messages, which gained the round filter, the
  // club search, the pill and the contenders' chart (about 0.7 KB in ES); 55,000 left no room.
  myWorld: { path: "/my-world", rsc: 56_000, html: 200_000 },
  // FootSimu Career (issue #267): the page carries the game's words and its landing text; the clubs are a static file of
  // their own (public/career), fetched when a game starts. 36.7-37.8 KB of RSC and 86.8-88.6 KB of HTML when set.
  career: { path: "/career", rsc: 41_000, html: 96_000 },
};

const size = async (url, headers = {}) => {
  const res = await fetch(url, { headers });
  assert.equal(res.status, 200, `${url}: HTTP ${res.status}`);
  return Buffer.byteLength(await res.text());
};

(async () => {
  // The sample club, its next game and its title chances, from the league page and the club page.
  const hrefs = async (path) => [...(await (await fetch(`${BASE_URL}${path}`)).text()).matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  const club = (await hrefs("/en/premier-league")).find((h) => /^\/en\/premier-league\/team\/[^/]+$/.test(h));
  assert.ok(club, "a club page link");
  const clubLinks = await hrefs(club);
  const found = {
    club: club.replace(/^\/en/, ""),
    match: clubLinks.find((h) => /^\/en\/premier-league\/match\//.test(h))?.replace(/^\/en/, ""),
    clubChance: clubLinks.find((h) => /\/team\/[^/]+\/chances\/title$/.test(h))?.replace(/^\/en/, ""),
    // A past round's report: the latest report's archive links to every round (its own included).
    oddsRound: (await hrefs("/en/premier-league/odds")).filter((h) => /^\/en\/premier-league\/odds\/matchday-\d+$/.test(h)).at(1)?.replace(/^\/en/, ""),
  };
  const failures = [];
  for (const [kind, budget] of Object.entries(BUDGETS)) {
    const path = budget.path.startsWith("/") ? budget.path : found[budget.path];
    assert.ok(path, `no sample ${kind} page`);
    for (const locale of ["en", "pt", "es"]) {
      const url = `${BASE_URL}/${locale}${path}`;
      const [rsc, html] = await Promise.all([size(url, { RSC: "1" }), size(url)]);
      console.log(`- ${locale} ${kind}: RSC ${rsc} (budget ${budget.rsc}), HTML ${html} (budget ${budget.html})`);
      if (rsc > budget.rsc) failures.push(`${url}: RSC payload ${rsc} bytes, over its ${budget.rsc} budget`);
      if (html > budget.html) failures.push(`${url}: HTML ${html} bytes, over its ${budget.html} budget`);
    }
  }
  assert.deepEqual(failures, [], failures.join("\n"));
  console.log("every page within its budget");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
