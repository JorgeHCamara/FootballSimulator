// Match pages' cost choices (#222), on a sample build:
// - Far-future games' pages follow their own clock (a safety net of at most a day, from the response's Cache-Control).
//   That they carry none of their league's tags, and a game inside the window all of them, is checked by
//   src/lib/farMatch.test.ts (a runtime-rendered page's tags aren't exposed by `next start`).
// - Links to match pages are rel="nofollow" while the pages say noindex, and stay visible, clickable, with the same
//   address, in EN, PT and ES, on desktop and phone.
// - Old finished games' pages (choice D) are rendered on request and kept by the CDN: a long public s-maxage, no ISR
//   page stored; a game inside the window is still an ISR page.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/match-pages.cjs

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const DAY = 86_400_000;
const LANGS = ["en", "pt", "es"];
const dateOf = (href) => Date.parse(`${href.slice(-10)}T12:00:00Z`);
const hrefsIn = (html, re) => [...new Set([...html.matchAll(re)].map((m) => m[1]))];

const get = async (url, headers = {}) => {
  const res = await fetch(url, { headers });
  return { res, html: await res.text() };
};

(async () => {
  // A club's fixtures: the games inside the window, and its next three wherever they fall (far ones included).
  const league = await get(`${BASE_URL}/en/premier-league`);
  const club = hrefsIn(league.html, /href="(\/en\/premier-league\/team\/[a-z0-9-]+)"/g)[0];
  assert.ok(club, "a sample club page");
  const clubPage = await get(`${BASE_URL}${club}`);
  const games = hrefsIn(clubPage.html, /href="(\/en\/premier-league\/match\/[a-z0-9-]+)"/g);
  const inWindow = games.find((g) => Math.abs(dateOf(g) - Date.now()) <= 5 * DAY);
  const far = games.filter((g) => dateOf(g) - Date.now() > 9 * DAY).at(0);
  assert.ok(inWindow, "a game inside the window");

  // C: nofollow on every link to a match page, the same address in every language, visible and clickable.
  for (const lang of LANGS) {
    const { html } = await get(`${BASE_URL}${club.replace(/^\/en\//, `/${lang}/`)}`);
    const anchors = [...html.matchAll(/<a\b[^>]*href="\/[a-z]{2}\/premier-league\/match\/[^"]+"[^>]*>/g)].map((m) => m[0]);
    assert.ok(anchors.length >= 2, `${lang}: the club page links its games`);
    for (const a of anchors) assert.match(a, /rel="nofollow"/, `${lang}: ${a}`);
    const hrefs = hrefsIn(html, new RegExp(`href="/${lang}(/premier-league/match/[a-z0-9-]+)"`, "g")).sort();
    assert.deepEqual(hrefs, hrefsIn(clubPage.html, /href="\/en(\/premier-league\/match\/[a-z0-9-]+)"/g).sort(), `${lang}: the same games as English`);
  }
  // Other pages' links to a match: the league's fixtures, the next-up rows (home): nofollow too.
  const leaguePreviews = [...league.html.matchAll(/<a\b[^>]*href="\/en\/premier-league\/match\/[^"]+"[^>]*>/g)].map((m) => m[0]);
  for (const a of leaguePreviews) assert.match(a, /rel="nofollow"/, a);
  const homeLinks = [...(await get(`${BASE_URL}/en`)).html.matchAll(/<a\b[^>]*href="\/[a-z0-9-]+\/match\/[^"]+"[^>]*>/g)].map((m) => m[0]);
  for (const a of homeLinks) assert.match(a, /rel="nofollow"/, a);
  // The page itself is still `noindex, follow`.
  const gamePage = await get(`${BASE_URL}${inWindow}`);
  assert.match(gamePage.html, /<meta name="robots" content="noindex, follow"/);

  const browser = await chromium.launch();
  try {
    for (const [name, viewport] of [["desktop", { width: 1280, height: 900 }], ["phone", { width: 390, height: 800 }]]) {
      for (const lang of LANGS) {
        const page = await browser.newPage({ viewport });
        // The fixtures are the club page's Fixtures tab (issue #254), opened by its address.
        await page.goto(`${BASE_URL}${club.replace(/^\/en\//, `/${lang}/`)}#fixtures`);
        const link = page.getByTestId("club-match-link").first();
        await link.waitFor({ state: "visible" });
        assert.ok((await link.innerText()).trim().length > 0, `${name} ${lang}: the link has its text`);
        assert.equal(await link.getAttribute("rel"), "nofollow");
        await Promise.all([page.waitForURL(/\/match\//), link.click()]);
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }

  // B: a far-future page has a clock of its own, at most a safety net; a game inside the window is an ISR page too.
  for (const lang of LANGS) {
    const near = inWindow.replace(/^\/en\//, `/${lang}/`);
    assert.ok((await get(`${BASE_URL}${near}`)).res.headers.get("x-nextjs-cache"), `${lang}: a game inside the window is an ISR page`);
    if (far) {
      const { res } = await get(`${BASE_URL}${far.replace(/^\/en\//, `/${lang}/`)}`);
      assert.equal(res.status, 200);
      const sMaxAge = Number(/s-maxage=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1]);
      assert.ok(sMaxAge > 0 && sMaxAge <= 86_400, `${lang}: a far-future page has its own clock of at most a day (${res.headers.get("cache-control")})`);
    }
  }

  // D: an old finished game: a key game of a past round's odds report links to it.
  const rounds = hrefsIn((await get(`${BASE_URL}/en/premier-league/odds`)).html, /href="(\/en\/premier-league\/odds\/matchday-\d+)"/g);
  let settled;
  for (const round of rounds) {
    const html = (await get(`${BASE_URL}${round}`)).html;
    settled = hrefsIn(html, /href="(\/en\/premier-league\/match\/[a-z0-9-]+)"/g).find((g) => Date.now() - dateOf(g) > 10 * DAY);
    if (settled) break;
  }
  assert.ok(settled, "a game played more than ten days ago, linked from a past round's report");
  for (const lang of LANGS) {
    const url = `${BASE_URL}${settled.replace(/^\/en\//, `/${lang}/`)}`;
    // (A server's very first render of a page lists its client chunks differently in the page and its flight data: Next's
    // cold start, not the page's. One throwaway request first, so both compared renders are warm; each is a fresh render.)
    await get(url);
    const first = await get(url);
    const second = await get(url);
    for (const { res } of [first, second]) {
      assert.equal(res.status, 200, url);
      const cc = res.headers.get("cache-control") ?? "";
      assert.match(cc, /^public, max-age=0, s-maxage=\d{5,}, stale-while-revalidate=\d+/, `${url}: ${cc}`);
      assert.doesNotMatch(cc, /private|no-store|no-cache/);
      assert.equal(res.headers.get("x-nextjs-cache"), null, `${url}: not an ISR page`);
    }
    // (Next adds an empty next-size-adjust meta to a server's first render of a font page: not the page's.)
    const bare = (html) => html.replace(/<meta name="next-size-adjust" content=""\/>/, "");
    assert.equal(bare(first.html), bare(second.html), `${url}: the same page twice`);
    // The page is the match page: the address, the canonical, the card and noindex stay the match page's.
    assert.match(first.html, new RegExp(`<link rel="canonical" href="[^"]*${settled.replace(/^\/en\//, `/${lang}/`)}"`));
    assert.match(first.html, /<meta name="robots" content="noindex, follow"/);
    assert.match(first.html, new RegExp(`og:image" content="[^"]*${settled.replace(/^\/en\//, `/${lang}/`)}/opengraph-image`));
  }
  // …and a game inside the window is still an ISR page.
  const isr = await get(`${BASE_URL}${inWindow}`);
  assert.ok(isr.res.headers.get("x-nextjs-cache"), `the window's game is an ISR page (${isr.res.headers.get("x-nextjs-cache")})`);

  console.log("match pages: links nofollow yet visible and clickable in EN/PT/ES on desktop and phone, far games on their own clock, settled games CDN-only with the same page every time");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
