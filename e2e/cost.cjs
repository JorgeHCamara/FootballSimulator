// Cost guards: what the CDN may keep, and what never reaches a function twice.
// - A match's "What this result means" (…/impact): public and cacheable (repeated requests too), kept by the CDN
//   by its kick-off (impactCacheControl: three hours within 48 hours of it, up to a day further off), the same
//   answer on every request, and the same numbers in EN, PT and ES.
// - A live share card: kept three days by the CDN, a week stale (browsers an hour); every card: e2e/cards.cjs.
// - /favicon.ico: the brand icon, a static file (no function).
// - /llms.txt serves the public guide. Unknown files (/wp-login.php, /xmlrpc.php) give a cacheable 404.
// - The home page: hourly (issue #240) or 60s with only fan invitations, in each language, and carrying none of its
//   leagues' tags (src/lib/untrackedRead.ts), so a result or a new round's snapshots doesn't rewrite it; checked on
//   the build's own record of each page's tags (.next/server/app/<locale>.meta). Its simulator data
//   (/api/home-sim/<code>) keeps the same clock.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/cost.cjs

const assert = require("node:assert/strict");
const { assertImpactCacheControl, kickoffOf } = require("./impactHeader.cjs");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

const sMaxAge = (header) => Number(/(?:^|[ ,])s-maxage=(\d+)/.exec(header ?? "")?.[1]);
const swr = (header) => Number(/stale-while-revalidate=(\d+)/.exec(header ?? "")?.[1]);

/** The numbers of an impact answer, without its words: what must be the same in every language. */
const numbersOf = (view) => ({
  scores: view.heads.map((h) => [h.key, h.score, h.team?.id ?? null]),
  rows: view.rows.map((r) => [r.key, r.kind, r.zone ?? null, r.cells.length, r.cells.map((c) => c.change.tone)]),
});

(async () => {
  const html = await (await fetch(`${BASE_URL}/en/premier-league`)).text();
  const matches = [...new Set([...html.matchAll(/href="(\/en\/premier-league\/match\/[^"]+)"/g)].map((m) => m[1]))];
  assert.ok(matches.length, "a sample match page link");

  // The impact answer: cacheable, stable, one set of numbers for the three languages.
  let checked = 0;
  for (const match of matches.slice(0, 3)) {
    const kickoff = kickoffOf(await (await fetch(`${BASE_URL}${match}`)).text());
    const views = {};
    for (const lang of ["en", "pt", "es"]) {
      const url = `${BASE_URL}${match.replace(/^\/en\//, `/${lang}/`)}/impact`;
      const askedAt = Date.now();
      const first = await fetch(url);
      const second = await fetch(url);
      const answeredAt = Date.now();
      for (const res of [first, second]) {
        assert.equal(res.status, 200, `${url}: HTTP ${res.status}`);
        const cc = res.headers.get("cache-control");
        assert.match(cc ?? "", /^public, max-age=0, /, `${url}: public`);
        assert.ok(sMaxAge(cc) >= 10800, `${url}: kept at least three hours by the CDN (${cc})`);
        assert.ok(swr(cc) >= 86400, `${url}: served stale at least a day (${cc})`);
        assert.doesNotMatch(cc ?? "", /no-store|private|no-cache/, `${url}: nothing that stops the CDN`);
        await assertImpactCacheControl(cc, kickoff, askedAt, answeredAt, url);
      }
      const [a, b] = [await first.text(), await second.text()];
      assert.equal(a, b, `${url}: the same answer on a repeated request`);
      views[lang] = JSON.parse(a);
    }
    if (views.en === null) continue;
    checked++;
    assert.deepEqual(numbersOf(views.pt), numbersOf(views.en), `${match}: PT's numbers are EN's`);
    assert.deepEqual(numbersOf(views.es), numbersOf(views.en), `${match}: ES's numbers are EN's`);
  }
  assert.ok(checked > 0, "at least one sample match with the impact section");

  // An unknown game's impact: a 404 the CDN keeps a while.
  const missing = await fetch(`${BASE_URL}/en/premier-league/match/nobody-vs-nobody-2026-01-01/impact`);
  assert.equal(missing.status, 404);
  assert.match(missing.headers.get("cache-control") ?? "", /^public, .*s-maxage=\d+/);

  // A live share card (an upcoming game's): three days at the CDN, a week stale, an hour in browsers.
  const card = await fetch(`${BASE_URL}${matches[0]}/opengraph-image`);
  assert.equal(card.status, 200);
  assert.equal(card.headers.get("content-type"), "image/png");
  const cardCc = card.headers.get("cache-control");
  assert.ok(sMaxAge(cardCc) >= 259200, `live card kept three days by the CDN (${cardCc})`);
  assert.ok(swr(cardCc) >= 604800, `live card served stale a week while it's drawn again (${cardCc})`);
  assert.match(cardCc ?? "", /(?:^|[ ,])max-age=3600(?:,|$)/, `browsers keep an hour (${cardCc})`);

  // /favicon.ico: the brand icon, served as a file.
  const favicon = await fetch(`${BASE_URL}/favicon.ico`);
  assert.equal(favicon.status, 200, "/favicon.ico");
  const icon = Buffer.from(await favicon.arrayBuffer());
  assert.deepEqual([...icon.subarray(0, 4)], [0, 0, 1, 0], "an .ico file");

  const guide = await fetch(`${BASE_URL}/llms.txt`, { redirect: "manual" });
  assert.equal(guide.status, 200, "/llms.txt");
  assert.match(guide.headers.get("content-type") ?? "", /^text\/plain/);
  const guideText = await guide.text();
  for (const lang of ["en", "pt", "es"]) assert.ok(guideText.includes(`https://footsimu.com/${lang}/fan-leagues`));

  // Not a language: a 404 (not a 500), cacheable.
  for (const path of ["/wp-login.php", "/xmlrpc.php"]) {
    const res = await fetch(`${BASE_URL}${path}`, { redirect: "manual" });
    assert.equal(res.status, 404, `${path}: HTTP ${res.status}`);
    const cc = res.headers.get("cache-control") ?? "";
    assert.doesNotMatch(cc, /no-store|private/, `${path}: cacheable (${cc})`);
    assert.ok(sMaxAge(cc) > 0, `${path}: kept by the CDN (${cc})`);
  }
  // …while the languages' own pages and redirects are as they were.
  assert.equal((await fetch(`${BASE_URL}/en`)).status, 200);
  assert.equal((await fetch(`${BASE_URL}/pt`)).status, 200);
  assert.equal((await fetch(`${BASE_URL}/es`)).status, 200);
  assert.equal((await fetch(`${BASE_URL}/`, { redirect: "manual" })).status, 307);

  // Mixed rails still have live data and keep the full hour.
  const fs = require("node:fs");
  const path = require("node:path");
  for (const lang of ["en", "pt", "es"]) {
    const res = await fetch(`${BASE_URL}/${lang}`);
    assert.equal(res.status, 200);
    const rail = (await res.text()).match(/data-testid="home-fan-moments"[\s\S]*?<\/section>/)?.[0];
    const kinds = Array.from(rail?.matchAll(/data-kind="([^"]+)"/g) ?? [], m => m[1]);
    assert.equal(kinds.length, 5, `/${lang}: five fan highlights`);
    const ttl = kinds.every(kind => kind === "invite") ? 60 : 3600;
    assert.equal(sMaxAge(res.headers.get("cache-control")), ttl, `/${lang}: ${res.headers.get("cache-control")}`);
    const meta = path.join(__dirname, "..", ".next", "server", "app", `${lang}.meta`);
    if (fs.existsSync(meta)) {
      const tags = (JSON.parse(fs.readFileSync(meta, "utf8")).headers?.["x-next-cache-tags"] ?? "").split(",");
      assert.deepEqual(tags.filter((t) => !t.startsWith("_N_T_")), [], `/${lang}: only its own route's tags, none of its leagues'`);
    }
  }
  for (const code of ["PL", "PD", "BSA"]) {
    const res = await fetch(`${BASE_URL}/api/home-sim/${code}`);
    assert.equal(res.status, 200);
    assert.equal(sMaxAge(res.headers.get("cache-control")), 3600, `/api/home-sim/${code}`);
    const pack = await res.json();
    assert.ok(pack === null || (Array.isArray(pack.teams) && Array.isArray(pack.games)), `/api/home-sim/${code}: a pack or none`);
  }
  assert.equal((await fetch(`${BASE_URL}/api/home-sim/XX`)).status, 404, "only the hero's leagues");

  console.log(`cost: impact cacheable by kick-off and the same in EN/PT/ES (${checked} games), live card three days, favicon, junk paths 404, home page on its hourly clock`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
