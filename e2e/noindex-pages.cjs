// A club's chance pages and the round reports (#290, choice F), on a sample build:
// - Both are rendered on request and kept by the CDN: a public s-maxage (half an hour for a chance page, an hour for a
//   report, with their stale windows), Vercel-CDN-Cache-Control the same, no ISR page stored, in EN, PT and ES.
// - The same content and robots as before: `noindex, follow`, their canonical (the latest round's is /odds).
// - Their cards (a round's movers-image and opengraph-image, the hub's opengraph-image) keep their own headers.
// - 404s stay 404s. The hub, club and league pages are still ISR pages.
// - Links to them say rel="nofollow" and stay visible and clickable, on desktop and phone.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/noindex-pages.cjs

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const LANGS = ["en", "pt", "es"];
const CHANCE = { cc: "public, max-age=0, s-maxage=1800, stale-while-revalidate=1800", cdn: "max-age=1800, stale-while-revalidate=1800" };
const ROUND = { cc: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400", cdn: "max-age=3600, stale-while-revalidate=86400" };
const hrefsIn = (html, re) => [...new Set([...html.matchAll(re)].map((m) => m[1]))];
// (The language switcher's links to the same page in another language, hrefLang, aren't the page's links to others.)
const anchorsTo = (html, re) => [...html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]).filter((a) => re.test(a) && !/hrefLang=/.test(a));
const inLang = (path, lang) => path.replace(/^\/en\//, `/${lang}/`);

const get = async (url) => {
  const res = await fetch(url);
  return { res, html: await res.text() };
};

/** A CDN-only page: 200, the choice's headers, not an ISR page, `noindex, follow`, its canonical. */
async function cdnOnly(path, want, canonical) {
  const { res, html } = await get(`${BASE_URL}${path}`);
  assert.equal(res.status, 200, path);
  assert.equal(res.headers.get("cache-control"), want.cc, `${path}: cache-control`);
  assert.equal(res.headers.get("vercel-cdn-cache-control"), want.cdn, `${path}: vercel-cdn-cache-control`);
  assert.equal(res.headers.get("x-nextjs-cache"), null, `${path}: not an ISR page`);
  assert.match(html, new RegExp(`<link rel="canonical" href="https://footsimu\\.com${canonical}"`), `${path}: canonical`);
  return html;
}

(async () => {
  // A club page and its chance pages.
  const league = await get(`${BASE_URL}/en/premier-league`);
  const club = hrefsIn(league.html, /href="(\/en\/premier-league\/team\/[a-z0-9-]+)"/g)[0];
  assert.ok(club, "a sample club page");
  for (const lang of LANGS) {
    const { res, html } = await get(`${BASE_URL}${inLang(club, lang)}`);
    assert.ok(res.headers.get("x-nextjs-cache"), `${lang}: the club page is still an ISR page`);
    const links = anchorsTo(html, /href="\/[a-z]{2}\/premier-league\/team\/[a-z0-9-]+\/chances\/[a-z]+"/);
    assert.ok(links.length >= 1, `${lang}: the club page links its chance pages`);
    for (const a of links) assert.match(a, /rel="nofollow"/, `${lang}: ${a}`);
  }
  const chance = hrefsIn((await get(`${BASE_URL}${club}`)).html, /href="(\/en\/premier-league\/team\/[a-z0-9-]+\/chances\/[a-z]+)"/g)[0];
  for (const lang of LANGS) {
    const path = inLang(chance, lang);
    const html = await cdnOnly(path, CHANCE, path);
    assert.match(html, /<meta name="robots" content="noindex, follow"/, `${path}: robots`);
    assert.match(html, /data-testid="club-chance-page"/);
    // Its race links other clubs' chance pages, and its chips the club's other outcomes: nofollow.
    const links = anchorsTo(html, /href="\/[a-z]{2}\/premier-league\/team\/[a-z0-9-]+\/chances\/[a-z]+"/);
    assert.ok(links.length >= 1, `${path}: links to other chance pages`);
    for (const a of links) assert.match(a, /rel="nofollow"/, `${path}: ${a}`);
    // The club's own page is a plain link.
    for (const a of anchorsTo(html, new RegExp(`href="${inLang(club, lang)}"`))) assert.doesNotMatch(a, /nofollow/, a);
  }

  // The round reports: the hub's archive, a past round and the latest round's own page.
  const hub = await get(`${BASE_URL}/en/premier-league/odds`);
  assert.ok(hub.res.headers.get("x-nextjs-cache"), "the /odds page is still an ISR page");
  const rounds = hrefsIn(hub.html, /href="(\/en\/premier-league\/odds\/matchday-\d+)"/g);
  assert.ok(rounds.length >= 2, "the archive lists rounds");
  for (const lang of LANGS) {
    const { html } = await get(`${BASE_URL}/${lang}/premier-league/odds`);
    const links = anchorsTo(html, /href="\/[a-z]{2}\/premier-league\/odds\/matchday-\d+"/);
    assert.equal(links.length, rounds.length, `${lang}: the same rounds`);
    for (const a of links) assert.match(a, /rel="nofollow"/, `${lang}: ${a}`);
  }
  const [latest, past] = rounds;
  for (const lang of LANGS) {
    const pastHtml = await cdnOnly(inLang(past, lang), ROUND, inLang(past, lang));
    assert.match(pastHtml, /<meta name="robots" content="noindex, follow"/, `${lang} past round: robots`);
    assert.match(pastHtml, /data-testid="odds-archive"/);
    // The latest round's own page: the /odds page's twin, as before.
    const latestHtml = await cdnOnly(inLang(latest, lang), ROUND, `/${lang}/premier-league/odds`);
    assert.doesNotMatch(latestHtml, /<meta name="robots" content="noindex/, `${lang} latest round: robots as before`);
  }

  // Their cards keep their own headers (images, not the pages' CDN-only ones).
  for (const path of [`${past}/movers-image`, `${past}/opengraph-image`, "/en/premier-league/odds/opengraph-image", `${club}/opengraph-image`]) {
    const res = await fetch(`${BASE_URL}${path}`);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get("content-type"), "image/png", path);
    assert.notEqual(res.headers.get("cache-control"), ROUND.cc, `${path}: its own cache-control`);
    assert.notEqual(res.headers.get("cache-control"), CHANCE.cc, `${path}: its own cache-control`);
    assert.equal(res.headers.get("vercel-cdn-cache-control"), null, `${path}: no CDN-only header`);
    await res.arrayBuffer();
  }

  // 404s stay 404s: no such outcome, round or club.
  for (const path of [`${club}/chances/top-four`, "/en/premier-league/team/not-a-club/chances/title", "/en/premier-league/odds/matchday-999", "/en/premier-league/odds/round-3"]) {
    assert.equal((await fetch(`${BASE_URL}${path}`)).status, 404, path);
  }

  // The links stay visible and clickable, on desktop and phone.
  const browser = await chromium.launch();
  try {
    for (const [name, viewport] of [["desktop", { width: 1280, height: 900 }], ["phone", { width: 390, height: 800 }]]) {
      for (const lang of LANGS) {
        const page = await browser.newPage({ viewport });
        await page.goto(`${BASE_URL}/${lang}/premier-league/odds`);
        const link = page.locator('[data-testid="odds-archive"] a').nth(1);
        await link.scrollIntoViewIfNeeded();
        assert.ok(await link.isVisible(), `${name} ${lang}: a past round's link is visible`);
        assert.equal(await link.getAttribute("rel"), "nofollow");
        await Promise.all([page.waitForURL(/\/odds\/matchday-\d+$/), link.click()]);
        await page.goto(`${BASE_URL}${inLang(club, lang)}`);
        const chanceLink = page.locator('[data-testid="club-chance-links"] a').first();
        await chanceLink.scrollIntoViewIfNeeded();
        assert.ok(await chanceLink.isVisible(), `${name} ${lang}: a chance page's link is visible`);
        assert.equal(await chanceLink.getAttribute("rel"), "nofollow");
        await Promise.all([page.waitForURL(/\/chances\/[a-z]+$/), chanceLink.click()]);
        await page.getByTestId("club-chance-page").waitFor();
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }

  console.log("noindex pages: chance pages and round reports CDN-only in EN/PT/ES with the same robots and canonical, cards on their own headers, 404s kept, links nofollow yet visible and clickable");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
