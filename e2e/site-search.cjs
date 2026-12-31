// The header's site-wide search (issue #251): leagues, cups and clubs, found in the browser.
// - In EN, PT and ES: the header search (desktop field, phone icon) opens the search with its input focused; a club,
//   a cup and a league are found under their localized groups and each result opens its page in the same language
//   (never a 404).
// - Keyboard: "/" and Ctrl+K open it (not while typing in another field), the arrows move through every group's
//   results, Enter opens the active one, Esc closes and gives the focus back to the header search.
// - Phones: the whole screen, no horizontal scroll, the page behind doesn't scroll, nothing moves when it opens.
// - Cost: the club index is fetched once, when the search first opens (never before), from the static file
//   (/search/clubs.<hash>.txt, kept a year by the CDN); no other request while typing; not in any page's HTML.
// - Without JavaScript the header search is a link to the home page's competitions.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/site-search.cjs

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const LOCALES = ["en", "pt", "es"];
const GROUPS = {
  en: { leagues: "Leagues", cups: "Cups", clubs: "Clubs" },
  pt: { leagues: "Campeonatos", cups: "Copas", clubs: "Clubes" },
  es: { leagues: "Ligas", cups: "Copas", clubs: "Clubes" },
};

/** Requests the page makes from now on (fetch and XHR, and the index file). */
function watchRequests(page) {
  const seen = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== new URL(BASE_URL).origin) return;
    if (["fetch", "xhr"].includes(request.resourceType()) || url.pathname.startsWith("/search/") || url.pathname.startsWith("/api/"))
      seen.push(`${request.resourceType()} ${url.pathname}${url.search}`);
  });
  return seen;
}

const options = (page) => page.getByTestId("site-search-option");
const activeId = (page) => page.getByTestId("site-search-input").getAttribute("aria-activedescendant");

async function search(page, query) {
  const input = page.getByTestId("site-search-input");
  await input.fill(query);
  await page.waitForFunction((q) => {
    const input = document.querySelector('[data-testid="site-search-input"]');
    return input && input.value === q && document.querySelector('[data-testid="site-search-option"], [data-testid="site-search-empty"]');
  }, query);
}

/** The group a result is under, by its heading. */
const groupOf = (option) => option.evaluate((el) => el.closest('[role="group"]').querySelector('[role="presentation"]').textContent.trim());

async function openFrom(page, testId) {
  await page.getByTestId(testId).click();
  await page.getByTestId("site-search").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.testid), "site-search-input", "the input has the focus");
}

(async () => {
  const browser = await chromium.launch();
  try {
    // Without JavaScript: links to the home page's competitions, in the page's language; no index in the HTML.
    for (const lang of LOCALES) {
      const html = await (await fetch(`${BASE_URL}/${lang}/premier-league`)).text();
      assert.ok(html.includes(`href="/${lang}#competitions"`), `${lang}: the no-JavaScript link`);
      assert.ok(!/clubs\.[0-9a-f]{10}\.txt/.test(html), `${lang}: the index isn't in the page`);
    }
    const noJs = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
    await noJs.goto(`${BASE_URL}/en/premier-league`);
    assert.equal(await noJs.getByTestId("header-search").getAttribute("href"), "/en#competitions");
    await noJs.context().close();

    // Desktop, each language: a club, a cup and a league, from the field.
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    for (const lang of LOCALES) {
      await page.goto(`${BASE_URL}/${lang}/premier-league`);
      const requests = watchRequests(page);
      await page.waitForTimeout(300);
      assert.equal(requests.filter((r) => r.includes("/search/")).length, 0, `${lang}: no index before the search opens`);
      const before = await page.getByTestId("header-search").boundingBox();
      await openFrom(page, "header-search");
      // Before typing: the home page's leagues.
      await options(page).first().waitFor();
      assert.equal(await groupOf(options(page).first()), GROUPS[lang].leagues);
      assert.equal(await options(page).first().getAttribute("href"), `/${lang}/premier-league`);
      const after = await page.getByTestId("header-search").boundingBox();
      assert.deepEqual([after.x, after.y, after.width], [before.x, before.y, before.width], `${lang}: nothing moves when it opens`);

      // Every game mode can be found by its menu label in the active language.
      for (const slug of ["my-world", "career", "fan-leagues", "quiz", "polls", "head-to-head"]) {
        await search(page, (await page.getByTestId(`nav-${slug}`).textContent()).trim());
        assert.equal(await options(page).first().getAttribute("href"), `/${lang}/${slug}`);
      }
      for (const [term, id] of [["Ronaldinho", "ronaldinho-vs-ronaldo"], ["Madrid Barcelona", "el-clasico"]]) {
        await search(page, term);
        assert.equal(await options(page).first().getAttribute("href"), `/${lang}/head-to-head#${id}`);
      }

      // A club (Série C's clubs are real in every build): its page, in this language.
      await search(page, "amazonas");
      await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="site-search-option"]')].some((a) => a.getAttribute("href")?.includes("/team/")));
      const club = options(page).filter({ hasText: "Amazonas" }).first();
      assert.equal(await groupOf(club), GROUPS[lang].clubs);
      assert.match(await club.innerText(), /Brasileirão Série C/, "the club's league under its name");
      const clubHref = await club.getAttribute("href");
      assert.equal(clubHref, `/${lang}/brasileirao-serie-c/team/amazonas`);
      await club.click();
      await page.waitForURL(`${BASE_URL}${clubHref}`);
      assert.equal(await page.getByTestId("site-search").count(), 0, "closed once a result is chosen");
      assert.equal((await fetch(`${BASE_URL}${clubHref}`)).status, 200);

      // A cup, by what it's called in this language too ("Copa da Inglaterra" in PT).
      await openFrom(page, "header-search");
      await search(page, lang === "pt" ? "copa da inglaterra" : "fa cup");
      const cup = options(page).first();
      assert.equal(await groupOf(cup), GROUPS[lang].cups);
      assert.equal(await cup.getAttribute("href"), `/${lang}/fa-cup`);
      // A league, accents left out, opened with Enter.
      await search(page, "brasileirao");
      const league = options(page).first();
      assert.equal(await groupOf(league), GROUPS[lang].leagues);
      assert.equal(await league.getAttribute("href"), `/${lang}/brasileirao`);
      await page.keyboard.press("Enter");
      await page.waitForURL(`${BASE_URL}/${lang}/brasileirao`);
      assert.equal((await fetch(`${BASE_URL}/${lang}/brasileirao`)).status, 200);

      // Nothing found: said so.
      await openFrom(page, "header-search");
      await search(page, "zzqx");
      assert.match(await page.getByTestId("site-search-empty").innerText(), /zzqx/);
      await page.keyboard.press("Escape");

      // Cost: the index once, no other request while typing (fetch, XHR, /api/).
      const index = requests.filter((r) => r.includes("/search/"));
      assert.equal(index.length, 1, `${lang}: the index fetched once (${requests.join(", ")})`);
      assert.match(index[0], /^fetch \/search\/clubs\.[0-9a-f]{10}\.txt$/);
      const other = requests.filter((r) => !r.includes("/search/") && !r.includes("_rsc=") && !/^fetch \/[a-z]{2}\//.test(r));
      assert.deepEqual(other, [], `${lang}: no other request while searching`);
      assert.equal(requests.filter((r) => r.includes("/api/")).length, 0);
    }
    // The index's file is kept a year by browsers and the CDN.
    const indexUrl = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name).find((n) => n.includes("/search/clubs.")));
    if (indexUrl) {
      const response = await fetch(indexUrl);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("cache-control") ?? "", /max-age=31536000/);
    }

    // Keyboard: "/" and Ctrl+K, the arrows across groups, Esc back to the header search.
    await page.goto(`${BASE_URL}/en/premier-league`);
    await page.locator("body").click({ position: { x: 4, y: 400 } });
    await page.keyboard.press("/");
    await page.getByTestId("site-search").waitFor();
    await search(page, "a");
    const ids = await options(page).evaluateAll((els) => els.map((el) => el.id));
    const groups = await page.locator('[data-testid="site-search-results"] [role="group"]').count();
    assert.ok(groups >= 2, "results in several groups");
    assert.equal(await activeId(page), ids[0]);
    for (let i = 1; i < ids.length; i++) {
      await page.keyboard.press("ArrowDown");
      assert.equal(await activeId(page), ids[i], "down through every group");
    }
    await page.keyboard.press("ArrowDown");
    assert.equal(await activeId(page), ids[0], "round to the first");
    await page.keyboard.press("ArrowUp");
    assert.equal(await activeId(page), ids.at(-1));
    assert.equal(await page.locator(`[id="${ids.at(-1)}"]`).getAttribute("aria-selected"), "true");
    // Hovering a result makes it the active one.
    await options(page).nth(1).hover();
    await options(page).nth(2).hover();
    assert.equal(await activeId(page), ids[2]);
    // Tab stays in the dialog.
    for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
    assert.ok(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="site-search"]'))), "the focus stays in the search");
    await page.getByTestId("site-search-input").focus();
    await page.keyboard.press("Escape");
    assert.equal(await page.getByTestId("site-search").count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.testid), "header-search", "the focus back on the header search");
    await page.keyboard.press("Control+k");
    await page.getByTestId("site-search").waitFor();
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflow), "hidden", "the page behind doesn't scroll");
    await page.getByTestId("site-search-close").click();
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflow), "visible");
    // Not while typing in another field: the home page's filter keeps its "/".
    await page.goto(`${BASE_URL}/en`);
    await page.locator("#competition-filter").click();
    await page.keyboard.press("/");
    await page.keyboard.press("Control+k");
    assert.equal(await page.getByTestId("site-search").count(), 0, "no search while typing in the filter");
    assert.equal(await page.locator("#competition-filter").inputValue(), "/");
    // The home page's competitions anchor (the no-JavaScript link's) still gives its filter the focus.
    await page.goto(`${BASE_URL}/en/premier-league`);
    await page.goto(`${BASE_URL}/en#competitions`);
    await page.waitForFunction(() => document.activeElement?.id === "competition-filter");
    await context.close();

    // Phones: the icon, the whole screen, touch-sized results, no horizontal scroll.
    for (const lang of LOCALES) {
      const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
      await phone.goto(`${BASE_URL}/${lang}/premier-league`);
      await phone.getByTestId("header-search-icon").tap();
      await phone.getByTestId("site-search").waitFor();
      assert.equal(await phone.evaluate(() => document.activeElement?.dataset.testid), "site-search-input");
      const panel = await phone.locator(".search-panel").boundingBox();
      assert.deepEqual([panel.x, panel.y, panel.width, panel.height], [0, 0, 390, 844], `${lang}: the whole screen`);
      // Above everything, the tab bar included.
      assert.ok(await phone.evaluate(() => Boolean(document.elementFromPoint(195, 830)?.closest('[data-testid="site-search"]'))), `${lang}: nothing over the search`);
      await search(phone, "fla");
      const heights = await options(phone).evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
      assert.ok(heights.every((h) => h >= 44), `${lang}: results at least 44px tall (${heights})`);
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, "no horizontal scroll");
      await search(phone, "copa do brasil");
      const cup = options(phone).first();
      assert.equal(await cup.getAttribute("href"), `/${lang}/copa-do-brasil`);
      await cup.tap();
      await phone.waitForURL(`${BASE_URL}/${lang}/copa-do-brasil`);
      await phone.context().close();
    }
    console.log("site-search e2e: ok");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
