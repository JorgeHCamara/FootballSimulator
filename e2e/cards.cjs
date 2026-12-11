// Share cards (the pages' og:image): one stable address each, kept for days by the CDN, cheap when wrong.
// - og:image and twitter:image are the same address, the page's own opengraph-image (with at most Next's content
//   hash: the same in EN, PT and ES and on every render, never a timestamp or a random parameter).
// - Every card (club, match, latest report, a round's report, its biggest movers) answers 200 image/png with
//   long-lived CDN headers (three days or a year, a week stale), the same image on a repeated request.
// - An address that names nothing (a club, game, round or league) is a 404 the CDN keeps, with nothing drawn;
//   an old twitter-image address is sent to the opengraph-image at the edge; a share link that holds no
//   prediction is sent to its league's own card (drawn at build time).
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/cards.cjs

const assert = require("node:assert/strict");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

const sMaxAge = (header) => Number(/(?:^|[ ,])s-maxage=(\d+)/.exec(header ?? "")?.[1]);
const swr = (header) => Number(/stale-while-revalidate=(\d+)/.exec(header ?? "")?.[1]);
const meta = (html, attr, name) => new RegExp(`<meta ${attr}="${name}" content="([^"]+)"`).exec(html)?.[1];

/** A page's og:image and twitter:image. */
async function imagesOf(path) {
  const res = await fetch(`${BASE_URL}${path}`);
  assert.equal(res.status, 200, `${path}: HTTP ${res.status}`);
  const html = await res.text();
  return { og: meta(html, "property", "og:image"), twitter: meta(html, "name", "twitter:image") };
}

/** A card: 200, a 1200×630 PNG, long-lived at the CDN, the same bytes when asked again. */
async function assertCard(path) {
  const first = await fetch(`${BASE_URL}${path}`);
  const second = await fetch(`${BASE_URL}${path}`);
  const bodies = [];
  for (const res of [first, second]) {
    assert.equal(res.status, 200, `${path}: HTTP ${res.status}`);
    assert.equal(res.headers.get("content-type"), "image/png", path);
    const cc = res.headers.get("cache-control") ?? "";
    assert.match(cc, /^public, /, `${path}: public (${cc})`);
    assert.doesNotMatch(cc, /no-store|no-cache|private/, `${path}: nothing that stops the CDN (${cc})`);
    assert.ok(sMaxAge(cc) >= 259200, `${path}: kept at least three days by the CDN (${cc})`);
    assert.ok(swr(cc) >= 604800, `${path}: served stale a week while it's drawn again (${cc})`);
    const body = Buffer.from(await res.arrayBuffer());
    assert.equal(body.subarray(1, 4).toString(), "PNG", path);
    assert.deepEqual([body.readUInt32BE(16), body.readUInt32BE(20)], [1200, 630], path);
    bodies.push(body);
  }
  assert.ok(bodies[0].equals(bodies[1]), `${path}: the same card on a repeated request`);
  return first.headers.get("cache-control");
}

/** A 404 the CDN keeps, without a card drawn. */
async function assertNotFound(path) {
  const res = await fetch(`${BASE_URL}${path}`, { redirect: "manual" });
  assert.equal(res.status, 404, `${path}: HTTP ${res.status}`);
  assert.notEqual(res.headers.get("content-type"), "image/png", `${path}: no card drawn`);
  const cc = res.headers.get("cache-control") ?? "";
  assert.ok(sMaxAge(cc) > 0 && /^public, /.test(cc), `${path}: a 404 the CDN keeps (${cc})`);
}

(async () => {
  const league = await (await fetch(`${BASE_URL}/en/premier-league`)).text();
  const club = [...league.matchAll(/href="\/en(\/premier-league\/team\/[a-z0-9-]+)"/g)][0]?.[1];
  const match = [...league.matchAll(/href="\/en(\/premier-league\/match\/[a-z0-9-]+)"/g)][0]?.[1];
  assert.ok(club && match, "a sample club and match page");
  const odds = await (await fetch(`${BASE_URL}/en/premier-league/odds`)).text();
  const round = [...odds.matchAll(/href="\/en(\/premier-league\/odds\/matchday-\d+)"/g)].map((m) => m[1]).find(Boolean);
  assert.ok(round, "a past round's report");
  // Issue #180: My World, the odds hub, the quiz and Past Winners have cards of their own (drawn at build time).
  const pages = [club, match, "/premier-league/odds", round, "/my-world", "/odds", "/quiz", "/premier-league/past-winners", "/copa-do-brasil/past-winners"];

  // One stable address per card, the same in every language and on every render.
  const hashes = new Map();
  for (const page of pages) {
    for (const lang of ["en", "pt", "es"]) {
      const path = `/${lang}${page}`;
      const first = await imagesOf(path);
      const again = await imagesOf(path);
      assert.deepEqual(again, first, `${path}: the same og:image and twitter:image on every render`);
      assert.ok(first.og, `${path}: an og:image`);
      assert.equal(first.twitter, first.og, `${path}: twitter:image is the og:image (one address, one copy at the CDN)`);
      const url = new URL(first.og);
      assert.equal(url.pathname, `${path}/opengraph-image`, `${path}: the page's own card`);
      // At most Next's content hash of the card's file: no timestamp, no random parameter.
      assert.match(url.search, /^(\?[0-9a-f]{16})?$/, `${path}: ${url.search}`);
      const kind = page;
      if (hashes.has(kind)) assert.equal(url.search, hashes.get(kind), `${path}: the same address scheme in every language`);
      hashes.set(kind, url.search);
      await assertCard(`${url.pathname}${url.search}`);
    }
  }
  // The movers card (the report's "Share the biggest movers").
  for (const lang of ["en", "pt", "es"]) await assertCard(`/${lang}${round}/movers-image`);

  // Issue #284: the card shown on a club page and in a report's movers links to the card itself, a link crawlers
  // aren't asked to follow (nofollow), opened in a new tab; the image still loads lazily.
  for (const lang of ["en", "pt", "es"]) {
    for (const [page, card] of [[club, "opengraph-image"], [round, "movers-image"]]) {
      const html = await (await fetch(`${BASE_URL}/${lang}${page}`)).text();
      const links = [...html.matchAll(/<a [^>]*href="([^"]*\/(?:opengraph-image|movers-image)[^"]*)"[^>]*>/g)];
      assert.ok(links.some((m) => m[1].endsWith(card)), `/${lang}${page}: a link to its ${card}`);
      for (const [tag] of links) {
        assert.match(tag, / target="_blank"/, `/${lang}${page}: ${tag}`);
        assert.match(tag, / rel="nofollow noopener"/, `/${lang}${page}: ${tag}`);
      }
      assert.match(html, new RegExp(`<img src="[^"]*/${card}"[^>]* loading="lazy"`), `/${lang}${page}: the card loads lazily`);
    }
  }

  // Addresses that name nothing: a cacheable 404, nothing drawn.
  for (const path of [
    "/en/premier-league/team/no-such-club/opengraph-image",
    "/en/no-such-league/team/arsenal/opengraph-image",
    "/en/premier-league/match/nobody-vs-nobody-2026-01-01/opengraph-image",
    "/pt/no-such-league/match/nobody-vs-nobody-2026-01-01/opengraph-image",
    "/en/premier-league/odds/matchday-999/opengraph-image",
    "/en/premier-league/odds/not-a-round/opengraph-image",
    "/es/premier-league/odds/not-a-round/movers-image",
    "/en/premier-league/odds/matchday-999/movers-image",
    "/en/no-such-league/odds/opengraph-image",
    "/en/no-such-league/share/abc/opengraph-image",
  ]) {
    await assertNotFound(path);
  }
  // The site's and the leagues' own cards are drawn at build time only: any other address is a 404.
  assert.equal((await fetch(`${BASE_URL}/en/no-such-league/opengraph-image`)).status, 404);
  assert.equal((await fetch(`${BASE_URL}/en/no-such-league/past-winners/opengraph-image`)).status, 404);
  assert.equal((await fetch(`${BASE_URL}/en/mls/past-winners/opengraph-image`)).status, 404, "no Past Winners page, no card");

  // An old twitter-image address: sent to the card at the edge.
  for (const page of [club, match, "/premier-league/odds", round]) {
    const res = await fetch(`${BASE_URL}/en${page}/twitter-image`, { redirect: "manual" });
    assert.equal(res.status, 308, `/en${page}/twitter-image: HTTP ${res.status}`);
    assert.equal(new URL(res.headers.get("location"), BASE_URL).pathname, `/en${page}/opengraph-image`);
  }

  // A share link without a readable prediction: its league's own card (no card drawn for it).
  const unread = await fetch(`${BASE_URL}/en/premier-league/share/not-a-prediction/opengraph-image`, { redirect: "manual" });
  assert.equal(unread.status, 307);
  assert.equal(unread.headers.get("location"), "/en/premier-league/opengraph-image");
  assert.ok(sMaxAge(unread.headers.get("cache-control")) > 0);

  console.log(`cards: one stable address per card in EN/PT/ES (${pages.length} kinds + movers), kept for days, 404s and redirects cheap`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
