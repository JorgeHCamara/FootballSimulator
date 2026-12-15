// The home page's "Next up": the next round of a competition (a league's whole matchday, a cup's next ten games and
// a link to the rest), its competition picker (every competition, search, keyboard, a sheet on phones, remembered in
// the browser) and the read-only /api/next-round route it reads another competition from. Desktop and a 390px phone,
// in EN, PT and ES.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/next-up.cjs

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const ONLY = process.env.E2E_ONLY;

async function step(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  process.stdout.write(`- ${name} … `);
  await fn();
  console.log("ok");
}

/** Each language's default competition, its round's word, a match's, "Showing the next…" and a search for the FA Cup. */
const LOCALES = {
  en: { league: "Premier League", slug: "premier-league", round: /Matchday \d+/, matches: (n) => `${n} matches`, showing: "Showing the next 10 of 20 matches", continents: ["Europe", "South America", "North America", "Asia", "World"] },
  pt: { league: "Brasileirão Série A", slug: "brasileirao", round: /Rodada \d+/, matches: (n) => `${n} jogos`, showing: "Mostrando os próximos 10 de 20 jogos", continents: ["Europa", "América do Sul", "América do Norte", "Ásia", "Mundo"] },
  es: { league: "La Liga", slug: "la-liga", round: /Jornada \d+/, matches: (n) => `${n} partidos`, showing: "Mostrando los próximos 10 de 20 partidos", continents: ["Europa", "Sudamérica", "Norteamérica", "Asia", "Mundo"] },
};

const DEVICES = {
  desktop: { viewport: { width: 1280, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};

const overflowOf = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Every row of the round: kick-off, odds, link, the clubs around "vs"; the day headings add up to the rows. */
async function checkRound(p, locale, { cup }) {
  const section = p.getByTestId("home-next-up");
  const rows = section.getByTestId("next-up-game");
  const count = await rows.count();
  assert.ok(count > 0, "games");
  if (cup) assert.equal(count, 10, "a cup shows ten");
  const days = section.getByTestId("next-up-day");
  let total = 0;
  for (let i = 0; i < (await days.count()); i++) total += await days.nth(i).getByTestId("next-up-game").count();
  assert.equal(total, count, "the days hold every game");
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i);
    assert.match((await row.getByTestId("match-kickoff").innerText()).trim(), /^\d{2}:\d{2}$/);
    const cells = row.getByTestId("next-up-odds").locator("span");
    const values = await cells.allTextContents();
    assert.equal(values.length, 3);
    for (const value of values) assert.match(value, /^\d+\s?%$/);
    const highest = Math.max(...values.map(parseFloat));
    assert.deepEqual(await cells.evaluateAll((els) => els.map((el) => el.classList.contains("nu-best"))), values.map((v) => parseFloat(v) === highest));
    // No "Fav" chip beside either club (removed): only the two names.
    assert.equal(await row.locator(".nu-fav").count(), 0, "no Fav chip");
    const href = await row.locator("a").getAttribute("href");
    if (cup) assert.equal(href, `/${locale}/fa-cup`);
    else assert.match(href, new RegExp(`^/${locale}/${LOCALES[locale].slug}/match/[a-z0-9-]+-vs-[a-z0-9-]+-\\d{4}-\\d{2}-\\d{2}$`));
    // Long names end in an ellipsis rather than pushing the row wider.
    assert.equal(await row.locator(".nu-name").first().evaluate((el) => getComputedStyle(el).textOverflow), "ellipsis");
  }
  // The clubs around "vs". Desktop: "Coventry [badge] vs [badge] Ipswich", the home club's name then its badge right
  // against "vs", the away club's badge then name, and "vs" and both badges in one column down the rows. Phones: the
  // two stacked, each badge first.
  const layout = await rows.evaluateAll((lis) =>
    lis.map((li) => {
      const box = (el) => el.getBoundingClientRect();
      const home = li.querySelector('[data-testid="next-up-home"]');
      const away = li.querySelector('[data-testid="next-up-away"]');
      const vs = li.querySelector(".nu-vs");
      const badge = (club) => box(club.querySelector(".nu-name").previousElementSibling ?? club.querySelector(".nu-name").nextElementSibling);
      return { home: { name: box(home.querySelector(".nu-name")), badge: badge(home) }, away: { name: box(away.querySelector(".nu-name")), badge: badge(away) }, vs: vs.offsetParent ? box(vs) : null };
    }),
  );
  const phone = (p.viewportSize()?.width ?? 1280) < 768;
  for (const [i, r] of layout.entries()) {
    if (phone) {
      assert.ok(r.home.badge.left < r.home.name.left && r.away.badge.left < r.away.name.left, `row ${i}: phone, each badge first`);
      assert.ok(r.away.name.top >= r.home.name.bottom - 1, `row ${i}: phone, the away club under the home club`);
      assert.equal(r.vs, null, "phone: no vs");
    } else {
      assert.ok(r.home.name.right <= r.home.badge.left + 0.5, `row ${i}: the home club's name, then its badge`);
      assert.ok(r.vs.left - r.home.badge.right <= 12, `row ${i}: the home badge right against vs (${r.vs.left - r.home.badge.right}px)`);
      assert.ok(r.away.badge.left - r.vs.right <= 12 && r.away.badge.right <= r.away.name.left + 0.5, `row ${i}: vs, the away badge, its name`);
      for (const key of ["vs"]) assert.ok(Math.abs(r[key].left - layout[0][key].left) < 1, `row ${i}: vs in one column`);
      assert.ok(Math.abs(r.home.badge.left - layout[0].home.badge.left) < 1 && Math.abs(r.away.badge.left - layout[0].away.badge.left) < 1, `row ${i}: the badges in one column`);
    }
  }
  assert.equal(await overflowOf(p), 0, "no sideways scroll");
  // No big bars, no dice.
  assert.equal(await section.getByTestId("match-dice").count(), 0);
  return count;
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  for (const [locale, l] of Object.entries(LOCALES)) {
    for (const [device, options] of Object.entries(DEVICES)) {
      await step(`${locale} ${device}: the league's round, the picker, a cup's next ten, remembered`, async () => {
        const ctx = await browser.newContext({ ...options, timezoneId: "Europe/London" });
        const p = await ctx.newPage();
        p.on("pageerror", (e) => errors.push(`${locale} ${device}: ${e.message}`));
        p.on("console", (m) => m.type() === "error" && !(m.location().url ?? "").includes("/_vercel/insights/") && errors.push(`${locale} ${device}: ${m.text()}`));
        await p.goto(`${BASE_URL}/${locale}`, { waitUntil: "networkidle" });
        const section = p.getByTestId("home-next-up");
        const title = section.getByTestId("next-up-title");

        // The default competition's whole round, by day.
        assert.match(await title.innerText(), new RegExp(`^${l.league} · ${l.round.source}$`));
        const count = await checkRound(p, locale, { cup: false });
        assert.match(await section.getByTestId("next-up-sub").innerText(), new RegExp(`^${l.matches(count)} · .+ · `));
        // The movers: beside the round on desktops, under it on phones; a legend for the bar.
        const movers = p.getByTestId("home-movers");
        assert.equal(await movers.getByTestId("movers-legend").locator("span").count(), 2);
        const [s, m] = await Promise.all([section.boundingBox(), movers.boundingBox()]);
        if (device === "desktop") assert.ok(m.x >= s.x + s.width && m.y < s.y + s.height, "desktop: movers on the right");
        else assert.ok(m.y >= s.y + s.height, "phone: movers under the round");
        if (device === "phone") assert.equal(await overflowOf(p), 0, "390px: no horizontal scroll");

        // The picker: every competition, by continent then country (a federation first, with a globe).
        const trigger = p.getByTestId("picker-trigger");
        assert.equal(await trigger.getAttribute("aria-haspopup"), "listbox");
        assert.match(await trigger.innerText(), new RegExp(l.league));
        await (device === "phone" ? trigger.tap() : trigger.click());
        const panel = p.getByTestId("picker-panel");
        await panel.waitFor();
        assert.equal(await trigger.getAttribute("aria-expanded"), "true");
        const list = p.getByRole("listbox");
        const opts = p.getByTestId("picker-option");
        const all = await opts.count();
        assert.ok(all >= 49, `${all} competitions`);
        assert.equal(await p.getByRole("option").count(), all);
        assert.match(await p.getByTestId("picker-count").innerText(), new RegExp(`^${all} `));
        assert.deepEqual((await list.locator(".cp-continent").allInnerTexts()).map((x) => x.trim().toLowerCase()), l.continents.map((x) => x.toLowerCase()));
        assert.equal(await list.locator(".cp-country").first().locator(".cp-globe").count(), 1, "UEFA first, with a globe");
        assert.ok((await list.locator(".cp-country .cp-tag").count()) > 20, "country code tags");
        assert.equal(await p.locator('[data-testid="picker-option"][aria-selected="true"]').getAttribute("data-slug"), l.slug);
        assert.equal(await p.locator('[data-testid="picker-option"][data-slug="fa-cup"] svg.cp-trophy').count(), 1, "a cup's trophy");
        assert.equal(await p.locator('[data-testid="picker-option"][data-slug="premier-league"] svg.cp-trophy').count(), 0);
        // The search box has the focus; a fixed-height list.
        assert.equal(await p.evaluate(() => document.activeElement?.dataset.testid), "picker-search");
        const { height } = await list.boundingBox();
        assert.ok(height >= 250 && height <= 330, `list height ${height}`);
        if (device === "phone") {
          // A sheet at the bottom over the dimmed page (the header too).
          const box = await panel.boundingBox();
          assert.ok(Math.abs(box.y + box.height - 844) <= 1 && box.width >= 389, "a bottom sheet");
          assert.equal(await p.evaluate(() => document.elementFromPoint(195, 10)?.className), "cp-backdrop");
        }
        // Arrows move the active option; Esc closes and gives the focus back to the button.
        const search = p.getByTestId("picker-search");
        const active = () => search.getAttribute("aria-activedescendant");
        const first = await active();
        await p.keyboard.press("ArrowDown");
        const second = await active();
        assert.notEqual(second, first);
        await p.keyboard.press("ArrowUp");
        assert.equal(await active(), first);
        await p.keyboard.press("Escape");
        await panel.waitFor({ state: "detached" });
        assert.equal(await p.evaluate(() => document.activeElement?.dataset.testid), "picker-trigger");
        assert.equal(await trigger.getAttribute("aria-expanded"), "false");

        // Search, then Enter: the FA Cup's next ten games, by kick-off, and the rest on its page.
        await (device === "phone" ? trigger.tap() : trigger.click());
        await search.fill("fa cup");
        assert.equal(await opts.count(), 1, "the search finds it");
        assert.match(await p.getByTestId("picker-count").innerText(), /^1 /);
        await search.fill("zzzz");
        assert.equal(await opts.count(), 0);
        await search.fill("FA cup");
        const answer = p.waitForResponse((r) => r.url().endsWith(`/api/next-round/${locale}/fa-cup`));
        await p.keyboard.press("Enter");
        const res = await answer;
        assert.equal(res.headers()["cache-control"], "public, s-maxage=1800, stale-while-revalidate=86400");
        await p.waitForFunction(() => document.querySelector('[data-testid="next-up-title"]')?.textContent.startsWith("FA Cup · "));
        assert.equal(await p.evaluate(() => document.activeElement?.dataset.testid), "picker-trigger", "the focus back on the button");
        assert.equal(await section.getAttribute("data-slug"), "fa-cup");
        await checkRound(p, locale, { cup: true });
        assert.equal((await section.getByTestId("next-up-cap").locator("span").innerText()).trim(), l.showing);
        assert.equal(await section.getByTestId("next-up-see-all").getAttribute("href"), `/${locale}/fa-cup`);
        assert.match(await section.getByTestId("next-up-see-all").innerText(), /20/);
        assert.equal(await section.getByTestId("next-up-see-round").getAttribute("href"), `/${locale}/fa-cup`);
        assert.match(await section.getByTestId("next-up-see-round").innerText(), /20/);
        // The cup's card: its favourites' chance to reach the next round, one legend.
        assert.equal(await movers.getByTestId("movers-legend").locator("span").count(), 1);
        assert.equal(await movers.getByTestId("mover-row").count(), 4);
        if (device === "phone") assert.equal(await overflowOf(p), 0, "390px: no horizontal scroll with the cup");
        // The address doesn't change (the page stays the indexable home page).
        assert.equal(new URL(p.url()).pathname, `/${locale}`);

        // Remembered in this browser: a new visit opens on the FA Cup.
        await p.reload({ waitUntil: "networkidle" });
        await p.waitForFunction(() => document.querySelector('[data-testid="next-up-title"]')?.textContent.startsWith("FA Cup · "));
        // Back to the default: forgotten.
        await (device === "phone" ? trigger.tap() : trigger.click());
        await search.fill(l.league);
        await p.locator(`[data-testid="picker-option"][data-slug="${l.slug}"]`).click();
        await p.waitForFunction((name) => document.querySelector('[data-testid="next-up-title"]')?.textContent.startsWith(`${name} · `), l.league);
        assert.equal(await p.evaluate(() => localStorage.getItem("footsimu.nextUp")), null);
        await ctx.close();
      });
    }
  }

  await step("filter a multi-day round by local date and restore all matches", async () => {
    const p = await browser.newPage({ ...DEVICES.phone, timezoneId: "Europe/London" });
    await p.route("**/api/next-round/en/fa-cup", async (route) => {
      const view = await (await route.fetch()).json();
      view.games.forEach((game, i) => {
        game[1] = i < 4 ? "2027-01-09T12:00:00Z" : "2027-01-10T16:00:00Z";
        game[4] = "Stadium of Light";
      });
      await route.fulfill({ json: view });
    });
    await p.addInitScript(() => localStorage.setItem("footsimu.nextUp", "fa-cup"));
    await p.goto(`${BASE_URL}/en`);
    const section = p.getByTestId("home-next-up");
    const all = section.getByRole("button", { name: "All days" });
    await all.waitFor();
    const sunday = section.getByRole("button", { name: "Sun 10 Jan" });
    await sunday.click();
    assert.equal(await sunday.getAttribute("aria-pressed"), "true");
    assert.equal(await section.getByTestId("next-up-game").count(), 6);
    assert.equal(await section.getByTestId("next-up-day").count(), 1);
    assert.equal(await overflowOf(p), 0);
    await all.click();
    assert.equal(await section.getByTestId("next-up-game").count(), 10);
    await p.close();
  });

  await step("a competition the data cache has nothing for: a link to its page", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await ctx.newPage();
    await p.goto(`${BASE_URL}/en`);
    // The sample Série C has no round to come: the route answers "no data".
    await p.getByTestId("picker-trigger").click();
    await p.getByTestId("picker-search").fill("serie c");
    await p.keyboard.press("Enter");
    const fallback = p.getByTestId("next-up-fallback");
    await fallback.locator("a").waitFor();
    assert.equal(await fallback.locator("a").getAttribute("href"), "/en/brasileirao-serie-c");
    await ctx.close();
  });

  await step("/api/next-round: read-only, small, kept by the CDN; anything else a 404 kept a day", async () => {
    for (const [path, status, cache] of [
      ["/api/next-round/en/premier-league", 200, "public, s-maxage=1800, stale-while-revalidate=86400"],
      ["/api/next-round/pt/fa-cup", 200, "public, s-maxage=1800, stale-while-revalidate=86400"],
      ["/api/next-round/es/champions-league", 200, "public, s-maxage=1800, stale-while-revalidate=86400"],
      ["/api/next-round/en/brasileirao-serie-c", 200, "public, s-maxage=60"],
      ["/api/next-round/en/not-a-league", 404, "public, max-age=3600, s-maxage=86400"],
      ["/api/next-round/fr/premier-league", 404, "public, max-age=3600, s-maxage=86400"],
    ]) {
      const res = await fetch(`${BASE_URL}${path}`);
      assert.equal(res.status, status, path);
      assert.equal(res.headers.get("cache-control"), cache, path);
      const body = await res.text();
      if (status === 200) assert.ok(Buffer.byteLength(body) < 6_000, `${path}: ${Buffer.byteLength(body)} bytes`);
      if (path.endsWith("/fa-cup")) {
        const view = JSON.parse(body);
        assert.equal(view.games.length, 10);
        assert.equal(view.total, 20);
        // Only what the list draws: no tables or season data.
        assert.deepEqual(Object.keys(view).sort(), ["cup", "games", "movers", "name", "page", "round", "slug", "total", "tz"]);
      }
    }
  });

  await browser.close();
  assert.deepEqual(errors, [], "browser errors");
  console.log("next-up: all good");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
