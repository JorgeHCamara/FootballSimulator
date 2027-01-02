// End-to-end smoke test for the league simulator.
// Usage: start the app (npm run build && npm start, or npm run dev), then
//   BASE_URL=http://localhost:3000 npm run test:e2e
// Requires Playwright with Chromium (npx playwright install chromium).

const assert = require("node:assert/strict");
const { assertImpactCacheControl } = require("./impactHeader.cjs");
const { chromium } = require("playwright");
const { fullSitemap, sitemapPieces } = require("./sitemap.cjs");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

/** The header's Leagues menu at a continent: opens the menu if it's closed, then picks the continent. */
const openContinent = async (menu, name) => {
  if (!(await menu.getByRole("button", { name, exact: true }).isVisible())) await menu.getByTestId("menu-leagues-button").click();
  await menu.getByRole("button", { name, exact: true }).click();
};
const LEAGUE = `${BASE_URL}/en/bundesliga`;
const UNITED_POLL_ID = "manchester-united-2026-27-relegation";

async function startWorldSeason(page, action = "click") {
  await page.getByTestId("world-start-season")[action]();
  await page.getByTestId("world-review").waitFor({ state: "detached" });
  const news = page.getByTestId("world-news");
  if (await news.count()) {
    await news.getByTestId("world-news-story").first().waitFor();
    await news.getByTestId("world-news-close")[action]();
  }
}

async function totalPoints(page) {
  const values = await page.locator('[data-testid="standings-row"] [data-testid="points"]').allInnerTexts();
  return values.reduce((sum, text) => sum + Number.parseInt(text, 10), 0);
}

async function tableOrder(page) {
  return page.locator('[data-testid="standings-row"] td:nth-child(2)').allInnerTexts();
}

/**
 * A league's club pages (from its own table's links), and the games inside the 7-day window (from those clubs'
 * fixture links): match pages are out of the sitemap (src/lib/indexPolicy.ts), so the tests find them on the site.
 */
async function clubPaths(request, slug) {
  const html = await (await request.get(`${BASE_URL}/en/${slug}`)).text();
  return [...new Set([...html.matchAll(new RegExp(`href="(/en/${slug}/team/[a-z0-9-]+)"`, "g"))].map((m) => m[1]))];
}
async function windowGames(request, slug) {
  const games = new Set();
  for (const club of await clubPaths(request, slug)) {
    const html = await (await request.get(`${BASE_URL}${club}`)).text();
    for (const m of html.matchAll(new RegExp(`href="(/en/${slug}/match/[a-z0-9-]+)"`, "g"))) games.add(m[1]);
  }
  // Club pages also link their next three games, wherever they fall (issue #181): only those inside the window.
  const day = 86_400_000;
  const inWindow = (path) => Math.abs(Date.parse(`${path.slice(-10)}T12:00:00Z`) - Date.now()) <= 8 * day;
  return [...games].filter(inWindow).sort();
}

/** E2E_ONLY="match pages" runs only the steps whose name contains it (for a quick rerun of one check). */
const ONLY = process.env.E2E_ONLY;

async function step(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  process.stdout.write(`- ${name} … `);
  await fn();
  console.log("ok");
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    // Vercel Web Analytics' script is only served on Vercel, so it 404s locally.
    if (m.type() === "error" && !(m.location().url ?? "").includes("/_vercel/insights/")) errors.push(m.text());
  });

  try {
    let initialPoints = 0;
    let simulatedOrder = [];

    await step("home page (Matchday Hub): league search, keyboard selection, persistence and language menu", async () => {
      const p = await browser.newPage({ colorScheme: "light" });
      await p.goto(BASE_URL + "/en", { waitUntil: "networkidle" });
      await p.getByTestId("hero-picker-trigger").click();
      assert.equal(await p.getByTestId("hero-picker-option").count(), 36);
      await p.getByTestId("hero-picker-search").fill("bundesliga");
      await p.keyboard.press("Enter");
      await p.locator('[data-testid="hero-open"][href="/en/bundesliga"]').waitFor();
      await p.getByTestId("hero-simulate-rest").click();
      await p.locator('[data-kind="simulated"]').waitFor();
      await p.reload();
      await p.locator('[data-testid="hero-open"][href="/en/bundesliga"]').waitFor();
      await p.getByTestId("hero-simulate-rest").waitFor();
      await p.locator(".locale-menu summary").click();
      await p.locator('.locale-menu a[lang="pt"]').click();
      await p.waitForURL(BASE_URL + "/pt");
      await p.locator('[data-testid="hero-open"][href="/pt/bundesliga"]').waitFor();
      assert.equal((await p.request.get(BASE_URL + "/api/hero/en/invalid")).status(), 404);
      await p.close();
    });

    await step("language menu survives a WebKit-style blur before a mobile tap", async () => {
      const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await p.goto(BASE_URL + "/pt/about", { waitUntil: "networkidle" });
      const summary = p.locator(".locale-menu summary");
      const english = p.locator('.locale-menu a[lang="en"]');
      await summary.tap();
      await summary.focus();
      // Safari drops focus without focusing the link between pointerdown and click.
      await english.evaluate(link => link.addEventListener("pointerdown", () => document.activeElement.blur(), { once: true }));
      await english.tap();
      await p.waitForURL(BASE_URL + "/en/about");
      await p.locator('html[lang="en"] .locale-menu a[lang="en"][aria-current="true"]').waitFor({ state: "attached" });
      assert.equal(await summary.innerText(), "EN");
      await p.close();
    });

    await step("league table renders 18 teams", async () => {
      await page.goto(LEAGUE);
      await page.waitForLoadState("networkidle");
      assert.equal(await page.locator('[data-testid="standings-row"]').count(), 18);
      initialPoints = await totalPoints(page);
    });

    await step("table positions are marked by zone (light and dark)", async () => {
      for (const colorScheme of ["light", "dark"]) {
        const ctx = await browser.newContext({ colorScheme });
        const p = await ctx.newPage();
        await p.goto(`${BASE_URL}/en/premier-league`);
        const zones = await p.locator('[data-testid="standings-row"]').evaluateAll((rows) =>
          // The league page's zones are a stripe on each row's left (issue #257 mockup).
          rows.map((r) => ({ zone: r.dataset.zone, bg: getComputedStyle(r).borderLeftColor })),
        );
        const kinds = zones.map((z) => z.zone);
        assert.deepEqual(kinds.slice(0, 6), ["championsLeague", "championsLeague", "championsLeague", "championsLeague", "europaLeague", "conferenceLeague"]);
        assert.deepEqual(kinds.slice(17), ["relegation", "relegation", "relegation"]);
        const clear = zones[10].bg;
        for (const i of [0, 4, 5, 19]) assert.notEqual(zones[i].bg, clear, `${colorScheme}: row ${i + 1} not marked`);
        assert.notEqual(zones[0].bg, zones[19].bg, `${colorScheme}: Champions League and relegation share a colour`);
        await ctx.close();
      }
    });

    await step("simulating a matchday adds points", async () => {
      await page.getByRole("button", { name: "Simulate matchday" }).click();
      const after = await totalPoints(page);
      // 9 matches: each adds 2 (draw) or 3 (win) points to the league total.
      assert.ok(after >= initialPoints + 18 && after <= initialPoints + 27, `${initialPoints} -> ${after}`);
    });

    await step("typing a score updates the table", async () => {
      const before = await totalPoints(page);
      await page.getByRole("button", { name: "Next matchday" }).click();
      const row = page.locator('[data-testid="match-row"]').first();
      await row.locator("input").nth(0).fill("3");
      await row.locator("input").nth(1).fill("1");
      assert.equal(await totalPoints(page), before + 3);
    });

    await step("undo reverts the last change", async () => {
      const before = await totalPoints(page);
      await page.getByRole("button", { name: "Undo" }).click();
      assert.equal(await totalPoints(page), before - 3);
    });

    await step("predictions survive a reload", async () => {
      await page.getByRole("button", { name: "Simulate rest of season" }).click();
      simulatedOrder = await tableOrder(page);
      const points = await totalPoints(page);
      await page.reload();
      await page.waitForLoadState("networkidle");
      await page.waitForFunction((p) => {
        const cells = [...document.querySelectorAll('[data-testid="standings-row"] [data-testid="points"]')];
        return cells.reduce((s, c) => s + Number.parseInt(c.textContent ?? "0", 10), 0) === p;
      }, points);
      assert.deepEqual(await tableOrder(page), simulatedOrder);
    });

    let shareUrl;
    await step("share link opens the predicted table read-only in a fresh browser", async () => {
      // Desktop: the Share button next to the table opens a menu.
      await page.locator('[data-testid="actions"] [data-testid="share-button"]').click();
      const menu = page.locator('[data-testid="share-menu"]');
      await menu.waitFor();
      assert.deepEqual((await menu.locator('[role="menuitem"]').allInnerTexts()).map((x) => x.replace(/^\W+/u, "").trim()), [
        "Copy link", "Post on X", "WhatsApp", "Reddit", "Facebook", "Download image",
      ]);
      await page.locator('[data-testid="share-copy"]').click();
      await page.locator('[data-testid="share-copy"]', { hasText: "Copied!" }).waitFor();
      shareUrl = await page.evaluate(() => navigator.clipboard.readText());
      assert.match(shareUrl, /\/en\/[a-z0-9-]+\/share\/[A-Za-z0-9_-]+$/);
      const leaguePath = new URL(shareUrl).pathname.replace(/\/share\/.*$/, "");
      assert.ok(shareUrl.length < 400, `share link ${shareUrl.length} characters`);
      // The X, WhatsApp, Reddit and Facebook links carry it.
      const x = await page.locator('[data-testid="share-x"]').getAttribute("href");
      assert.ok(x.startsWith("https://x.com/intent/post?text=") && x.includes(encodeURIComponent(shareUrl)));
      assert.ok((await page.locator('[data-testid="share-whatsapp"]').getAttribute("href")).startsWith("https://wa.me/?text="));
      assert.ok((await page.locator('[data-testid="share-reddit"]').getAttribute("href")).includes(`url=${encodeURIComponent(shareUrl)}`));
      assert.ok((await page.locator('[data-testid="share-facebook"]').getAttribute("href")).includes(`u=${encodeURIComponent(shareUrl)}`));
      assert.equal(await page.locator('[data-testid="share-download"]').getAttribute("href"), `${new URL(shareUrl).pathname}/opengraph-image`);
      // Each channel is counted (Vercel Analytics custom event).
      assert.match(await page.evaluate(() => JSON.stringify(window.vaq ?? [])), /"Share".*"copy"/);
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "detached" });

      const fresh = await browser.newContext();
      const other = await fresh.newPage();
      await other.goto(shareUrl);
      await other.locator('[data-testid="share-page"]').waitFor();
      assert.deepEqual(await tableOrder(other), simulatedOrder);
      // Read-only: no actions, no fixtures to edit.
      assert.equal(await other.locator('[data-testid="actions"]').count(), 0);
      assert.equal(await other.locator('[data-testid="fixtures"]').count(), 0);
      // Proper link-preview tags.
      const meta = (selector) => other.locator(selector).getAttribute("content");
      assert.match(await meta('meta[property="og:title"]'), /^My .+ prediction/);
      assert.ok((await meta('meta[property="og:image"]')).includes("/share/") && (await meta('meta[property="og:image"]')).includes("opengraph-image"));
      assert.equal(await meta('meta[name="twitter:card"]'), "summary_large_image");
      // One address per card: X shows the same one (src/app/[locale]/[league]/share/[code]/opengraph-image.tsx).
      assert.equal(await meta('meta[name="twitter:image"]'), await meta('meta[property="og:image"]'));
      assert.match(await meta('meta[name="robots"]'), /noindex/);
      // "Make your own prediction": the league page; "Start from this prediction": loads it there.
      assert.equal(await other.locator('[data-testid="make-own"]').getAttribute("href"), leaguePath);
      await other.locator('[data-testid="start-from"]').click();
      await other.getByText("Loaded a shared simulation.").waitFor();
      assert.deepEqual(await tableOrder(other), simulatedOrder);
      await fresh.close();
    });

    await step("a game's row: the score, the dice and the preview link; the dice rolls likely scores", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/premier-league`);
      const fixtures = p.locator('[data-testid="fixtures"]');
      const row = fixtures.locator('[data-testid="match-row"]').filter({ has: p.locator('svg[data-icon="dices"]') }).first();
      await row.waitFor();
      // No chances, likeliest scores or tooltips by the game.
      assert.equal(await p.locator('[data-testid="match-odds"]').count(), 0);
      assert.doesNotMatch(await fixtures.innerText(), /%|Likely/);
      assert.equal(await row.locator("[title]").count(), 0, "no tooltips in the row");
      const dice = row.getByRole("button", { name: "Simulate this match" });
      assert.equal(await row.getByRole("button").count(), 1, "the dice is the only button");
      // Next to it, the game's preview page (a chart icon), both a full fingertip on phones.
      const preview = row.getByRole("link", { name: "Match preview" });
      assert.match(await preview.getAttribute("href"), /^\/en\/premier-league\/match\/[a-z0-9-]+-vs-[a-z0-9-]+-\d{4}-\d{2}-\d{2}$/);
      assert.equal(await preview.locator('svg[data-icon="chart-column"]').count(), 1);
      // Every game of the matchday has one (played ones too), and the dice where a score can still be entered.
      const rows = fixtures.locator('[data-testid="match-row"]');
      assert.equal(await fixtures.getByRole("link", { name: "Match preview" }).count(), await rows.count());
      // Rolling fills in a realistic score, a different one each time.
      const scores = [];
      const read = () => row.locator("input").evaluateAll((inputs) => inputs.map((x) => x.value).join("-"));
      for (let i = 0; i < 8; i++) {
        const before = await read();
        await dice.click();
        // The score changes (a re-roll never repeats the one already there).
        await p.waitForFunction(
          ([id, previous]) => [...document.querySelectorAll(`[data-fixture="${id}"] input`)].map((x) => x.value).join("-") !== previous,
          [await row.getAttribute("data-fixture"), before],
        );
        const [home, away] = (await read()).split("-").map(Number);
        scores.push(`${home}-${away}`);
        assert.ok(home + away <= 5, `${home}-${away}`);
      }
      for (let i = 1; i < scores.length; i++) assert.notEqual(scores[i], scores[i - 1], "each roll changes the score");
      assert.ok(new Set(scores).size <= 6, `at most 6 different scores: ${[...new Set(scores)]}`);
      await p.getByRole("button", { name: "Reset" }).click();
      const confirm = p.getByRole("dialog");
      if (await confirm.count()) await confirm.getByRole("button", { name: /Reset/ }).click();
      await p.close();
    });

    await step("cup dice: likely scores too, a different one each roll", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/fa-cup`);
      const row = p.locator('[data-testid="match-row"]').filter({ has: p.getByRole("button", { name: "Simulate this match" }) }).first();
      await row.waitFor();
      const dice = row.getByRole("button", { name: "Simulate this match" });
      const read = () => row.locator('input[type="number"]').evaluateAll((inputs) => inputs.slice(0, 2).map((x) => x.value).join("-"));
      const scores = [];
      for (let i = 0; i < 8; i++) {
        const before = await read();
        await dice.click();
        await p.waitForFunction(
          ([el, previous]) => [...el.querySelectorAll('input[type="number"]')].slice(0, 2).map((x) => x.value).join("-") !== previous,
          [await row.elementHandle(), before],
        );
        const score = await read();
        const [home, away] = score.split("-").map(Number);
        assert.ok(home + away <= 5, score);
        scores.push(score);
      }
      assert.ok(new Set(scores).size <= 6, `at most 6 different scores: ${[...new Set(scores)]}`);
      await p.close();
    });

    await step("cup buttons: Simulate round and Simulate to the final fill in realistic scores", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const goals = () =>
        p.locator('[data-testid="match-row"]').evaluateAll((rows) =>
          rows.map((r) => [...r.querySelectorAll('input[type="number"]')].slice(0, 2).map((x) => Number(x.value || 0))).filter((s) => s.length === 2),
        );
      await p.goto(`${BASE_URL}/en/fa-cup`);
      await p.getByRole("button", { name: "Simulate round" }).click();
      await p.getByRole("button", { name: "Simulate to the final" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      // Every round's games (shown round by round, from the round stepper): none a long shot.
      const steps = p.locator('[data-testid="round-bar"] button');
      const rounds = await steps.count();
      let checked = 0;
      for (let r = 0; r < Math.max(1, rounds); r++) {
        if (rounds) await steps.nth(r).click();
        for (const [home, away] of await goals()) {
          assert.ok(home + away <= 5, `${home}-${away}`);
          checked++;
        }
      }
      assert.ok(checked > 0);
      await p.close();
    });

    await step("icons are Lucide icons, not emojis", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1D400}-\u{1D7FF}]/u;
      for (const path of ["en/premier-league", "en/fa-cup", "en/argentina-primera-division"]) {
        await p.goto(`${BASE_URL}/${path}`);
        await p.locator("main").waitFor();
        const share = p.locator('[data-testid="actions"] [data-testid="share-button"]').first();
        if (await share.count()) await share.click();
        assert.doesNotMatch(await p.locator("body").innerText(), emoji, path);
      }
      // The dice, the share menu and the matchday arrows are Lucide's.
      await p.goto(`${BASE_URL}/en/premier-league`);
      assert.ok((await p.locator('[data-testid="fixtures"] svg[data-icon="dices"]').count()) > 0);
      assert.equal(await p.locator('[data-testid="fixtures"] svg[data-icon="chevron-left"]').count(), 1);
      await p.locator('[data-testid="actions"] [data-testid="share-button"]').click();
      assert.deepEqual(await p.locator('[data-testid="share-menu"] svg').evaluateAll((s) => s.map((x) => x.dataset.icon)), ["link", "send", "message-circle", "messages-square", "thumbs-up", "download"]);
      await p.close();
    });

    await step("share card: a 1200×630 PNG per league and language, cached, with a branded fallback", async () => {
      const png = async (path) => {
        const res = await page.request.get(`${BASE_URL}${path}`);
        assert.equal(res.status(), 200, path);
        assert.equal(res.headers()["content-type"], "image/png", path);
        assert.match(res.headers()["cache-control"], /s-maxage=31536000/, path);
        const body = await res.body();
        assert.equal(body.subarray(1, 4).toString(), "PNG", path);
        return { width: body.readUInt32BE(16), height: body.readUInt32BE(20), bytes: body.length };
      };
      const card = await png(`${new URL(shareUrl).pathname}/opengraph-image`);
      assert.deepEqual([card.width, card.height], [1200, 630]);
      // An old twitter-image link: sent to the same card.
      assert.deepEqual(await png(`${new URL(shareUrl).pathname}/twitter-image`).then((c) => [c.width, c.height]), [1200, 630]);
      // Other leagues and languages, from their own Share menus.
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      for (const path of ["pt/brasileirao", "es/greek-super-league", "pt/austrian-bundesliga"]) {
        await p.goto(`${BASE_URL}/${path}`);
        await p.locator('[data-testid="actions"] [data-testid="share-button"]').click();
        const image = await p.locator('[data-testid="share-download"]').getAttribute("href");
        assert.match(image, new RegExp(`^/${path}/share/[A-Za-z0-9_-]+/opengraph-image$`));
        const c = await png(image);
        assert.deepEqual([c.width, c.height], [1200, 630], path);
      }
      await p.close();
      // An unreadable link: the league's branded card.
      const fallback = await png("/en/premier-league/share/not-a-prediction/opengraph-image");
      assert.deepEqual([fallback.width, fallback.height], [1200, 630]);
      // …and its page goes to the league page.
      const res = await page.request.get(`${BASE_URL}/en/premier-league/share/not-a-prediction`, { maxRedirects: 0 });
      assert.ok([307, 308].includes(res.status()) && res.headers().location.endsWith("/en/premier-league"));
      // Leagues without a single table (MLS) share their page, as before.
      const mls = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await mls.goto(`${BASE_URL}/en/mls`);
      await mls.locator('[data-testid="actions"] [data-testid="share-button"]').click();
      assert.match(await mls.locator('[data-testid="share-download"]').getAttribute("href"), /^\/en\/mls\/opengraph-image$/);
      await mls.close();
    });

    await step("share on phones: native share sheet, image sharing, fallbacks, thumb-sized sticky bar", async () => {
      const phone = async (init) => {
        const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true, permissions: ["clipboard-read", "clipboard-write"] });
        await ctx.addInitScript(init);
        const p = await ctx.newPage();
        await p.goto(`${BASE_URL}/en/premier-league`);
        return { ctx, p, bar: p.locator('[data-testid="share-bar"]') };
      };
      // Native share available (Android Chrome, iOS Safari): one tap opens the sheet with the link.
      let { ctx, p, bar } = await phone(() => {
        window.__shares = [];
        navigator.share = async (data) => { window.__shares.push({ ...data, files: data.files?.length ?? 0 }); };
        navigator.canShare = (data) => Boolean(data?.files);
      });
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360, "no sideways scroll at 360px");
      assert.equal(await p.locator('[data-testid="actions"] [data-testid="share-button"]').isVisible(), false, "phones: no Share among the actions");
      const button = bar.locator('[data-testid="share-button"]');
      assert.ok((await button.boundingBox()).height >= 44, "at least 44px tall");
      // Static, right under the results: it never covers the table when scrolling.
      assert.equal(await bar.evaluate((e) => getComputedStyle(e.parentElement).position), "static");
      const tableBox = await p.locator('[data-testid="standings"]').boundingBox();
      const barBox = await bar.boundingBox();
      assert.ok(barBox.y >= tableBox.y + tableBox.height, "the bar is below the table");
      await p.locator('[data-testid="standings-row"]').nth(5).scrollIntoViewIfNeeded();
      const covered = await p.evaluate(() => {
        const bar = document.querySelector('[data-testid="share-bar"]').getBoundingClientRect();
        return [...document.querySelectorAll('[data-testid="standings-row"]')].some((r) => {
          const row = r.getBoundingClientRect();
          return row.bottom > bar.top && row.top < bar.bottom;
        });
      });
      assert.equal(covered, false, "no table row under the bar");
      await button.tap();
      await p.waitForFunction(() => window.__shares.length === 1);
      const shared = await p.evaluate(() => window.__shares[0]);
      assert.match(shared.url, /\/en\/premier-league\/share\//);
      assert.match(shared.title, /Premier League/);
      assert.equal(await p.locator('[data-testid="share-menu"]').count(), 0, "no menu after sharing");
      // Files can be shared: the card itself (Stories, Status).
      await bar.locator('[data-testid="share-image"]').tap();
      await p.waitForFunction(() => window.__shares.length === 2, null, { timeout: 30000 });
      assert.equal(await p.evaluate(() => window.__shares[1].files), 1);
      await ctx.close();

      // Closing the share sheet is not an error: nothing else opens.
      ({ ctx, p, bar } = await phone(() => {
        navigator.share = async () => { throw new DOMException("Share canceled", "AbortError"); };
      }));
      await bar.locator('[data-testid="share-button"]').tap();
      await p.waitForTimeout(300);
      assert.equal(await p.locator('[data-testid="share-menu"]').count(), 0);
      await ctx.close();

      // A failing share sheet falls back to the menu, with a note.
      ({ ctx, p, bar } = await phone(() => {
        navigator.share = async () => { throw new DOMException("Not supported", "NotSupportedError"); };
      }));
      await bar.locator('[data-testid="share-button"]').tap();
      await p.locator('[data-testid="share-menu"]').waitFor();
      assert.match(await p.locator('[data-testid="share-menu"]').innerText(), /Couldn't open the share sheet/);
      await ctx.close();

      // No Web Share API (older browsers, desktop Firefox): the menu, and no image button.
      ({ ctx, p, bar } = await phone(() => {
        delete Navigator.prototype.share;
        delete navigator.share;
      }));
      assert.equal(await bar.locator('[data-testid="share-image"]').count(), 0);
      await bar.locator('[data-testid="share-button"]').tap();
      await p.locator('[data-testid="share-menu"]').waitFor();
      await p.locator('[data-testid="share-copy"]').tap();
      await p.locator('[data-testid="share-copy"]', { hasText: "Copied!" }).waitFor();
      await ctx.close();
    });

    await step("chances tab shows probabilities", async () => {
      await page.getByRole("tab", { name: "Chances" }).click();
      await page.locator('[data-testid="chances"]').waitFor({ timeout: 20_000 });
      // Season fully simulated, so exactly one team has a 100% title chance.
      const titles = await page.locator('[data-testid="title-chance"]').allInnerTexts();
      assert.equal(titles.filter((x) => x === "100%").length, 1);
    });

    await step("reset asks for confirmation in a modal", async () => {
      await page.getByRole("tab", { name: "Table" }).click();
      let nativeDialog = false;
      page.on("dialog", (d) => {
        nativeDialog = true;
        d.dismiss();
      });
      const predicted = await totalPoints(page);
      const modal = page.getByRole("dialog", { name: "Reset this league?" });

      await page.getByRole("button", { name: "Reset", exact: true }).click();
      await modal.waitFor();
      await modal.getByRole("button", { name: "Cancel" }).click();
      await modal.waitFor({ state: "hidden" });
      assert.equal(await totalPoints(page), predicted, "cancel keeps predictions");

      await page.getByRole("button", { name: "Reset", exact: true }).click();
      await modal.waitFor();
      await page.keyboard.press("Escape");
      await modal.waitFor({ state: "hidden" });
      assert.equal(await totalPoints(page), predicted, "Esc keeps predictions");

      await page.getByRole("button", { name: "Reset", exact: true }).click();
      await modal.getByRole("button", { name: "Reset predictions" }).click();
      await modal.waitFor({ state: "hidden" });
      assert.equal(await totalPoints(page), initialPoints);
      assert.equal(nativeDialog, false, "no native browser dialog");
    });

    await step("matchday dropdown is readable in dark mode", async () => {
      const ctx = await browser.newContext({ colorScheme: "dark" });
      const p = await ctx.newPage();
      await p.goto(LEAGUE);
      const colors = await p.locator('[data-testid="matchday-select"] option').first().evaluate((o) => {
        const cs = getComputedStyle(o);
        return { color: cs.color, background: cs.backgroundColor };
      });
      // Compare perceived lightness (Tailwind 4 emits lab() colours).
      const lightness = (c) => {
        const lab = c.match(/^lab\(([\d.]+)/);
        if (lab) return Number(lab[1]);
        const [r, g, b] = c.match(/\d+(\.\d+)?/g).map(Number);
        return ((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255) * 100;
      };
      assert.ok(lightness(colors.background) < 20, `dark background: ${colors.background}`);
      assert.ok(lightness(colors.color) > 80, `light text: ${colors.color}`);
      // Played games show their score and kick-off only: no "Final" label that reads like a cup final.
      await p.locator('[data-testid="matchday-select"]').selectOption({ index: 0 });
      const played = p.locator('[data-testid="fixtures"] [data-testid="match-row"]');
      assert.ok((await played.count()) > 0);
      for (const row of await played.allInnerTexts()) assert.doesNotMatch(row, /\bfinal\b/i, row);
      await ctx.close();
    });

    await step("Série B play-off decides the four promoted clubs", async () => {
      const ctx = await browser.newContext();
      const p = await ctx.newPage();
      await p.goto(`${BASE_URL}/en/brasileirao-serie-b`);
      // The play-off is the last entry in the matchday selector, after Matchday 38.
      const options = await p.locator('[data-testid="matchday-select"] option').allInnerTexts();
      assert.deepEqual(options.slice(-2), ["Matchday 38", "Play-off"]);
      await p.locator('[data-testid="matchday-select"]').selectOption({ label: "Play-off" });
      await p.locator('[data-testid="fixtures"] [data-testid="playoff"]').waitFor();
      assert.equal(await p.locator('[data-testid="playoff-tie"]').count(), 2);
      // Before the league ends the legs show positions, not clubs.
      const placeholders = await p.locator('[data-testid="playoff-placeholder"]').allInnerTexts();
      assert.equal(placeholders.length, 4);
      assert.match(placeholders[0], /6th place[\s\S]*3rd place/);
      assert.match(placeholders[1], /3rd place[\s\S]*6th place/);
      assert.match(placeholders[2], /5th place[\s\S]*4th place/);
      assert.equal(await p.getByRole("button", { name: "Simulate matchday" }).isDisabled(), true, "play-off locked until the season ends");
      assert.equal(await p.locator('[data-testid="promoted-team"]').count(), 0, "nothing promoted before the season ends");

      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.locator('[data-testid="promoted-team"]').first().waitFor();
      const promoted = await p.locator('[data-testid="promoted-team"]').allInnerTexts();
      assert.equal(promoted.length, 4);
      assert.equal(await p.locator('[data-testid="playoff-result"]').count(), 2);

      // 1st and 2nd go up directly; each play-off winner is one of its tie's two clubs.
      const names = await p.locator('[data-testid="standings-row"] td:nth-child(2)').allInnerTexts();
      assert.ok(promoted[0].includes(names[0]) && promoted[1].includes(names[1]), "1st and 2nd promoted");
      const winners = promoted.slice(2).map((x) => x.split("\n")[0]);
      assert.ok([names[2], names[5]].some((n) => winners[0].includes(n) || n.includes(winners[0])), "3v6 winner");
      assert.ok([names[3], names[4]].some((n) => winners[1].includes(n) || n.includes(winners[1])), "4v5 winner");
      await ctx.close();
    });

    await step("Championship 2026/27 play-off: eliminators, semis, Wembley final, 3 promoted", async () => {
      const ctx = await browser.newContext();
      const p = await ctx.newPage();
      await p.goto(`${BASE_URL}/en/championship`);
      assert.equal(await p.locator('[data-testid="standings-row"]').count(), 24);
      const options = await p.locator('[data-testid="matchday-select"] option').allInnerTexts();
      assert.deepEqual(options.slice(-2), ["Matchday 46", "Play-off"]);
      await p.locator('[data-testid="matchday-select"]').selectOption({ label: "Play-off" });
      const rounds = await p.locator('[data-testid="playoff-round"] h3').allInnerTexts();
      assert.deepEqual(rounds.map((r) => r.toLowerCase()), ["eliminators", "semi-finals", "final"]);
      const placeholders = await p.locator('[data-testid="playoff-placeholder"]').allInnerTexts();
      assert.match(placeholders[0], /5th place[\s\S]*8th place/);

      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.locator('[data-testid="promoted-team"]').first().waitFor();
      assert.equal(await p.locator('[data-testid="promoted-team"]').count(), 3);
      assert.equal(await p.locator('[data-testid="playoff-result"]').count(), 5, "2 eliminators, 2 semis, 1 final");
      assert.match(await p.locator('[data-testid="playoff-result"]').last().innerText(), /goes up to Premier League/);
      assert.match(await p.locator('[data-testid="promoted"] h2').innerText(), /Premier League \d{4}/); // "2027/28" with real data
      await ctx.close();
    });

    await step("Primeira Liga and Eredivisie pages; Série B and Eredivisie stay in the menu", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      for (const slug of ["primeira-liga", "eredivisie"]) {
        await p.goto(`${BASE_URL}/en/${slug}`);
        assert.equal(await p.locator('[data-testid="standings-row"]').count(), 18, slug);
      }
      await p.goto(`${BASE_URL}/pt`);
      const menu = p.locator('[data-testid="league-menu"]');
      await openContinent(menu, "América do Sul");
      assert.deepEqual((await menu.locator("#menu-br a").allInnerTexts()).map((x) => x.trim()), ["Brasileirão Série A", "Brasileirão Série B", "Brasileirão Série C"]);
      const states = menu.getByRole("button", { name: "Estaduais", exact: true });
      assert.equal(await states.getAttribute("aria-expanded"), "false");
      const brazil = menu.locator("#menu-br");
      const height = await brazil.evaluate(el => el.offsetHeight);
      await states.click();
      assert.equal(await brazil.evaluate(el => el.offsetHeight), height);
      assert.ok(await brazil.locator("ul:popover-open").isVisible());
      assert.equal(await states.getAttribute("aria-expanded"), "true");
      assert.deepEqual(await menu.locator("#menu-br ul a").allInnerTexts(), [
        "Campeonato Alagoano", "Campeonato Baiano", "Campeonato Carioca", "Campeonato Catarinense", "Campeonato Cearense",
        "Campeonato Gaúcho", "Campeonato Goiano", "Campeonato Mineiro", "Campeonato Paranaense", "Campeonato Paulista", "Campeonato Pernambucano",
      ]);
      await states.press("Enter");
      assert.equal(await menu.locator("#menu-br ul a").count(), 0);
      await p.close();
    });

    await step("League One and League Two: 24 clubs, zones and play-offs", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const expected = {
        "league-one": { promotion: [1, 2], promotionPlayoff: [3, 6], relegation: [21, 24], semi: /3rd place × 6th place/ },
        "league-two": { promotion: [1, 3], promotionPlayoff: [4, 7], relegation: [23, 24], semi: /4th place × 7th place/ },
      };
      for (const [slug, zones] of Object.entries(expected)) {
        await p.goto(`${BASE_URL}/en/${slug}`);
        const kinds = await p.locator('[data-testid="standings-row"]').evaluateAll((r) => r.map((x) => x.dataset.zone));
        assert.equal(kinds.length, 24, slug);
        for (const kind of ["promotion", "promotionPlayoff", "relegation"]) {
          const [from, to] = zones[kind];
          const at = kinds.flatMap((k, i) => (k === kind ? [i + 1] : []));
          assert.deepEqual([at[0], at.at(-1), at.length], [from, to, to - from + 1], `${slug} ${kind}`);
        }
        await p.locator('[data-testid="matchday-select"]').selectOption("-1");
        assert.match(await p.locator('[data-testid="playoff"]').innerText(), zones.semi, slug);
      }
      await p.close();
    });

    await step("2. Bundesliga, Serie B and Ligue 2: zones, play-offs, menus", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const expected = {
        "2-bundesliga": { rows: 18, zones: { promotion: [1, 2], promotionPlayoff: [3, 3], relegationPlayoff: [16, 16], relegation: [17, 18] } },
        "serie-b": { rows: 20, zones: { promotion: [1, 2], promotionPlayoff: [3, 8], relegationPlayoff: [16, 17], relegation: [18, 20] }, rounds: ["preliminary round", "semi-finals", "final"], text: /5th place × 8th place/ },
        "ligue-2": { rows: 18, zones: { promotion: [1, 2], promotionPlayoff: [3, 5], relegationPlayoff: [16, 16], relegation: [17, 18] }, rounds: ["play-off 1", "play-off 2"], text: /4th place × 5th place/ },
      };
      for (const [slug, e] of Object.entries(expected)) {
        await p.goto(`${BASE_URL}/en/${slug}`);
        const kinds = await p.locator('[data-testid="standings-row"]').evaluateAll((r) => r.map((x) => x.dataset.zone));
        assert.equal(kinds.length, e.rows, slug);
        for (const [kind, [from, to]] of Object.entries(e.zones)) {
          const at = kinds.flatMap((k, i) => (k === kind ? [i + 1] : []));
          assert.deepEqual([at[0], at.at(-1), at.length], [from, to, to - from + 1], `${slug} ${kind}`);
        }
        const options = await p.locator('[data-testid="matchday-select"] option').allInnerTexts();
        if (!e.rounds) {
          assert.ok(!options.includes("Play-off"), `${slug}: no bracket (play-offs against other leagues)`);
          continue;
        }
        await p.locator('[data-testid="matchday-select"]').selectOption("-1");
        const playoff = p.locator('[data-testid="playoff"]');
        assert.deepEqual((await playoff.locator('[data-testid="playoff-round"] h3').allInnerTexts()).map((x) => x.trim().toLowerCase()), e.rounds, slug);
        assert.match(await playoff.innerText(), e.text, slug);
      }
      // Ligue 2: the play-off winner isn't promoted yet, it faces Ligue 1's 16th.
      await p.goto(`${BASE_URL}/en/ligue-2`);
      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.locator('[data-testid="promoted-contender"]').waitFor();
      assert.equal(await p.locator('[data-testid="promoted-team"]').count(), 2);
      assert.match(await p.locator('[data-testid="promoted-contender"]').innerText(), /plays Ligue 1's 16th over two legs/);
      // Header: the second divisions sit under their country, top division first.
      const menu = p.locator('[data-testid="league-menu"]');
      for (const [country, flag, leagues] of [["Germany", "de", ["Bundesliga", "2. Bundesliga"]], ["Italy", "it", ["Serie A", "Serie B"]], ["France", "fr", ["Ligue 1", "Ligue 2"]]]) {
        // Countries sit in the Europe panel.
        await openContinent(menu, "Europe");
        await menu.locator(`#menu-${flag}`).waitFor();
        assert.deepEqual((await menu.locator(`#menu-${flag} a`).allInnerTexts()).map((x) => x.trim()), leagues, country);
        await p.keyboard.press("Escape");
      }
      await p.close();
    });

    await step("Eerste Divisie: reserve teams can't go up, places pass to first teams", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/eerste-divisie`);
      const rows = p.locator('[data-testid="standings-row"]');
      assert.equal(await rows.count(), 20);
      const info = await rows.evaluateAll((r) => r.map((x) => ({ zone: x.dataset.zone, reserve: !!x.querySelector('[data-testid="reserve-tag"]') })));
      assert.equal(info.filter((r) => r.reserve).length, 2, "two reserve sides in the sample");
      assert.ok(info.filter((r) => r.reserve).every((r) => r.zone === ""), "reserve sides have no zone");
      const firstTeams = info.filter((r) => !r.reserve).map((r) => r.zone);
      assert.deepEqual(firstTeams.slice(0, 9), ["promotion", "promotion", ...Array(6).fill("promotionPlayoff"), ""]);
      assert.match(await p.locator("main").textContent(), /Reserve teams can't be promoted/); // every tab's text (issue #257)
      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.locator('[data-testid="promoted-contender"]').waitFor();
      const promoted = await p.locator('[data-testid="promoted-team"]').allInnerTexts();
      assert.equal(promoted.length, 2);
      assert.ok(promoted.every((t) => !t.startsWith("Jong")), promoted.join(" | "));
      assert.match(await p.locator('[data-testid="promoted-contender"]').innerText(), /plays Eredivisie's 16th over two legs/);
      await p.locator('[data-testid="matchday-select"]').selectOption("-1");
      assert.doesNotMatch(await p.locator('[data-testid="playoff"]').innerText(), /^Jong /m);
      await p.close();
    });

    await step("Segunda División: 22 clubs, B teams skipped, two-legged play-off", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/segunda-division`);
      const rows = p.locator('[data-testid="standings-row"]');
      assert.equal(await rows.count(), 22);
      const info = await rows.evaluateAll((r) => r.map((x) => ({ zone: x.dataset.zone, reserve: !!x.querySelector('[data-testid="reserve-tag"]'), name: x.innerText })));
      assert.deepEqual(info.filter((r) => r.reserve).map((r) => /Real Sociedad II|RC Celta Fortuna/.test(r.name)), [true, true]);
      const firstTeams = info.filter((r) => !r.reserve).map((r) => r.zone);
      assert.deepEqual(firstTeams.slice(0, 7), ["promotion", "promotion", ...Array(4).fill("promotionPlayoff"), ""]);
      // Relegation follows the real position, reserve sides included: 19th–22nd.
      assert.deepEqual(info.slice(18).map((r) => r.zone), Array(4).fill("relegation"));
      assert.ok(info.slice(0, 18).every((r) => r.zone !== "relegation"));
      await p.locator('[data-testid="matchday-select"]').selectOption("-1");
      const text = await p.locator('[data-testid="playoff"]').innerText();
      assert.match(text, /3rd place × 6th place/);
      assert.match(text, /hosts the 2nd leg and goes through if the aggregate is level/);
      await p.close();
    });

    await step("Past Winners for the cups: a third tab beside Fixtures and Chances (in the page), a page saying the history is coming (out of search results), its Fixtures and Chances tabs back", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      for (const slug of ["fa-cup", "efl-cup", "copa-del-rey", "dfb-pokal", "coppa-italia", "copa-do-brasil"]) {
        await p.goto(`${BASE_URL}/en/${slug}`);
        assert.deepEqual((await p.locator('[role="tablist"]').first().locator('[role="tab"]').allInnerTexts()).map((x) => x.trim()), ["Fixtures", "Chances", "Past Winners", "Info & FAQ"], slug);
      }
      await p.goto(`${BASE_URL}/en/fa-cup`);
      // The tab is in the page (Jorge's mockup): the history to come, and a link to its page.
      await p.getByTestId("past-winners-tab").click();
      await p.waitForURL(/\/en\/fa-cup#winners$/);
      await p.getByTestId("cup-past-winners").waitFor({ state: "visible" });
      await p.getByTestId("past-winners-all").click();
      await p.waitForURL(/\/en\/fa-cup\/past-winners$/);
      assert.equal((await p.locator("h1").innerText()).trim(), "FA Cup past winners");
      await p.getByTestId("past-winners-coming-soon").waitFor();
      assert.equal(await p.getByTestId("past-winners-row").count(), 0);
      assert.match(await p.locator('meta[name="robots"]').getAttribute("content"), /noindex/);
      assert.equal((await p.getByTestId("view-table").innerText()).trim(), "Fixtures");
      await p.getByTestId("view-chances").click();
      await p.waitForURL(/\/en\/fa-cup#chances$/);
      await p.locator('[role="tab"][aria-selected="true"]', { hasText: "Chances" }).waitFor();
      const sitemap = await fullSitemap(BASE_URL);
      assert.doesNotMatch(sitemap, /fa-cup\/past-winners/, "not in the sitemap until it has its history");
      await p.goto(`${BASE_URL}/pt/copa-do-brasil/past-winners`);
      assert.equal((await p.locator("h1").innerText()).trim(), "Campeões anteriores da Copa do Brasil");
      await p.close();
    });

    await step("the Copa do Brasil's real past winners (issue #270): the cup page's tab and its own page, 1989 to 2026, winners and runners-up only, in the sitemap and indexed; EN/PT/ES", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/copa-do-brasil#winners`);
      const tab = p.getByTestId("cup-past-winners");
      await tab.waitFor({ state: "visible" });
      assert.equal(await tab.getByTestId("past-winners-coming-soon").count(), 0);
      const tabRows = tab.getByTestId("past-winners-row");
      assert.match(await tabRows.first().innerText(), /2026[\s\S]*Palmeiras[\s\S]*Grêmio/);
      assert.equal(await tab.locator('[data-place="third"]').count(), 0, "no third place on a cup's list");
      assert.match(await tab.getByTestId("past-winners-titles").innerText(), /#1\s+6 titles\s+Cruzeiro/i);
      assert.equal(await tab.getByTestId("past-winners-scroll").locator('[aria-hidden]').first().locator("span").count(), 3, "season, winner, runner-up");
      await tab.getByTestId("past-winners-all").click();
      await p.waitForURL(/\/en\/copa-do-brasil\/past-winners$/);
      assert.equal((await p.locator("h1").innerText()).trim(), "Copa do Brasil past winners");
      const rows = p.getByTestId("past-winners-row");
      assert.equal(await rows.count(), 38);
      assert.match(await rows.first().innerText(), /2026[\s\S]*Palmeiras[\s\S]*Grêmio/);
      assert.match(await rows.last().innerText(), /1989[\s\S]*Grêmio[\s\S]*Sport/);
      assert.equal(await p.locator('[data-place="third"]').count(), 0);
      assert.equal(await p.getByTestId("past-winners-coming-soon").count(), 0);
      assert.equal(await p.locator('meta[name="robots"][content*="noindex"]').count(), 0, "indexable once it has rows");
      const description = await p.locator('meta[name="description"]').getAttribute("content");
      assert.match(description, /winner and runner-up since 1989/);
      assert.doesNotMatch(description + (await p.getByTestId("past-winners-page").locator("header").innerText()), /third/i);
      // A club search, and the decade chips (one name since 1989).
      await p.getByTestId("past-winners-search").fill("Criciúma");
      assert.equal(await rows.count(), 1, "1991, its one final");
      await p.getByTestId("past-winners-search").fill("");
      assert.ok((await p.getByTestId("past-winners-chip").allInnerTexts()).some((c) => /2020s/.test(c)));
      for (const [locale, heading, line] of [
        ["pt", "Campeões anteriores da Copa do Brasil", /campeões e vices da Copa do Brasil desde 1989/],
        ["es", "Campeones anteriores de la Copa do Brasil", /campeones y subcampeones de la Copa do Brasil desde 1989/],
      ]) {
        await p.goto(`${BASE_URL}/${locale}/copa-do-brasil/past-winners`);
        assert.equal((await p.locator("h1").innerText()).trim(), heading);
        assert.match(await p.getByTestId("past-winners-page").locator("header").innerText(), line);
        assert.equal(await p.getByTestId("past-winners-row").count(), 38);
      }
      const sitemap = await fullSitemap(BASE_URL);
      assert.match(sitemap, /\/en\/copa-do-brasil\/past-winners</, "in the sitemap");
      assert.doesNotMatch(sitemap, /fa-cup\/past-winners/, "the other cups still out");
      // A phone: no sideways scroll, no third place.
      await p.setViewportSize({ width: 360, height: 800 });
      await p.goto(`${BASE_URL}/en/copa-do-brasil/past-winners`);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      assert.equal(await p.locator('[data-place="third"]').count(), 0);
      await p.close();
    });

    await step("FA Cup: round cards, simulated draws, bracket, champion, chances, share", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/fa-cup`);
      const bar = p.locator('[data-testid="round-bar"] button');
      assert.deepEqual(
        (await bar.allInnerTexts()).map((x) => x.split("\n")[0].replace(/\s*✓$/, "").trim()),
        ["First Round", "Second Round", "Third Round", "Fourth Round", "Fifth Round", "Quarter-finals", "Semi-finals", "Final"],
      );
      const ties = p.locator('[data-testid="cup-tie"]');
      assert.equal(await ties.count(), 40, "40 first-round ties");
      assert.equal(await ties.first().locator("input").count(), 2, "playable ties first");
      assert.equal(await ties.last().locator("input").count(), 0, "played ties show the result");
      assert.match(await p.locator('[data-testid="round-grid"]').innerText(), /L1|L2|NL/, "division tags");
      await bar.nth(1).click();
      await p.locator('[data-testid="pending-round"]').waitFor();
      assert.match(await p.locator('[data-testid="pending-round"]').innerText(), /after the First Round/);
      await bar.nth(0).click();

      // Penalties only while the game is level; a winner clears the shoot-out score.
      const openTie = ties.filter({ has: p.locator("input") }).first();
      const fixtureId = await openTie.locator('[data-testid="match-row"]').getAttribute("data-fixture");
      const tie = p.locator(`[data-testid="cup-tie"]:has([data-fixture="${fixtureId}"])`);
      await tie.locator("input").nth(0).fill("1");
      await tie.locator("input").nth(1).fill("1");
      const line = tie.locator('[data-testid="shootout-line"]');
      await line.waitFor();
      await line.locator("input").nth(0).fill("4");
      await line.locator("input").nth(1).fill("3");
      assert.equal(await tie.getAttribute("data-winner"), await tie.getAttribute("data-home"));
      // Every card in the round is as tall as the one with penalties, on desktop and tablet.
      for (const width of [1280, 900]) {
        await p.setViewportSize({ width, height: 900 });
        const heights = await ties.evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))]);
        assert.equal(heights.length, 1, `equal card heights at ${width}px: ${heights.join(", ")}`);
      }
      await p.setViewportSize({ width: 1280, height: 900 });
      await tie.locator("input").nth(0).fill("2");
      await line.waitFor({ state: "detached" });
      assert.equal(await tie.getAttribute("data-winner"), await tie.getAttribute("data-home"));
      await tie.locator("input").nth(0).fill("0");
      await tie.locator("input").nth(1).fill("0");
      await line.waitFor();
      assert.deepEqual(await line.locator("input").evaluateAll((els) => els.map((e) => e.value)), ["", ""], "old shoot-out score cleared");
      assert.equal(await tie.getAttribute("data-winner"), "");
      await p.getByRole("button", { name: "Reset" }).click();
      await p.getByRole("button", { name: "Reset predictions" }).click();

      // Simulate the first round: the second round is drawn, each winner once.
      await p.getByRole("button", { name: "Simulate round" }).click();
      await p.locator('[data-testid="simulated-draw-note"]').waitFor();
      assert.equal(await ties.count(), 20, "second round drawn");
      const clubs = await ties.evaluateAll((els) => els.flatMap((e) => [e.dataset.home, e.dataset.away]));
      assert.equal(new Set(clubs).size, 40, "every winner exactly once in the second round");
      const before = await ties.evaluateAll((els) => els.map((e) => e.textContent));
      await p.locator('[data-testid="new-draw"]').click();
      await p.waitForTimeout(200);
      const after = await ties.evaluateAll((els) => els.map((e) => e.textContent));
      assert.notDeepEqual(before, after, "New draw reshuffles");

      // Down to the final: bracket, Wembley, champion with a road to the final.
      await p.getByRole("button", { name: "Simulate to the final" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      assert.equal(await p.locator('[data-testid="bracket-round"]').count(), 3);
      assert.match(await p.locator('[data-testid="cup-bracket"]').innerText(), /Wembley/);
      assert.equal(await p.locator('[data-testid="cup-tie"]').count(), 7, "4 quarter-finals, 2 semis, 1 final");
      // The bracket follows the draw: each semi-final's quarter-finals sit beside it, home side's first.
      const column = (i) => p.locator('[data-testid="bracket-round"]').nth(i).locator('[data-testid="cup-tie"]').evaluateAll((els) => els.map((e) => ({ home: e.dataset.home, away: e.dataset.away, winner: e.dataset.winner })));
      const [qf, sf, fin] = [await column(0), await column(1), await column(2)];
      assert.deepEqual(qf.map((t) => t.winner), sf.flatMap((t) => [t.home, t.away]), "quarter-finals ordered by the semi-final draw");
      assert.deepEqual(sf.map((t) => t.winner), [fin[0].home, fin[0].away], "semi-finals ordered by the final");
      const champion = await p.locator('[data-testid="champion"]').innerText();
      assert.match(champion, /FA Cup \d{4}\/\d{2} winner/);
      assert.match(champion, /Third Round: \d+–\d+ v /);
      assert.ok((await bar.allInnerTexts()).every((x) => x.includes("Complete")));

      // Share link reproduces the bracket and champion in a fresh browser.
      const shareUrl = await p.evaluate(async () => {
        const original = navigator.clipboard.writeText;
        let copied = "";
        navigator.clipboard.writeText = async (text) => { copied = text; };
        document.querySelector('[data-testid="actions"] button:last-child').click();
        await new Promise((r) => setTimeout(r, 50));
        navigator.clipboard.writeText = original;
        return copied;
      });
      assert.match(shareUrl, /[?&]r=/);
      assert.match(shareUrl, /[?&]f=1/, "drawn fairly, and the link says so");
      const fresh = await (await browser.newContext()).newPage();
      await fresh.goto(shareUrl);
      await fresh.locator('[data-testid="champion-team"]').waitFor();
      assert.equal(await fresh.locator('[data-testid="champion-team"]').innerText(), await p.locator('[data-testid="champion-team"]').innerText());
      await fresh.context().close();
      // A link from before the fair draw (no f=1) opens with the draw it was made with, and passes it on when shared again.
      const old = await (await browser.newContext()).newPage();
      await old.goto(shareUrl.replace(/[?&]f=1/, ""));
      // The link is applied once the page has taken it out of the address.
      await old.waitForFunction(() => !location.search.includes("r="));
      const reshared = await old.evaluate(async () => {
        let copied = "";
        navigator.clipboard.writeText = async (text) => { copied = text; };
        document.querySelector('[data-testid="actions"] button:last-child').click();
        await new Promise((r) => setTimeout(r, 50));
        return copied;
      });
      assert.match(reshared, /[?&]r=/);
      assert.doesNotMatch(reshared, /[?&]f=1/);
      await old.context().close();

      // Chances: every club still in (per the real results), win chances add up to about 100%.
      await p.getByRole("button", { name: "Reset" }).click();
      await p.getByRole("button", { name: "Reset predictions" }).click();
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="cup-chances"]').waitFor({ timeout: 90000 });
      await p.getByRole("button", { name: /Show all/ }).click();
      const rows = await p.locator('[data-testid="cup-chance-row"]').count();
      assert.equal(rows, 80 - 20 + 44, "60 first-round survivors/unplayed clubs plus 44 entrants");
      const wins = await p.locator('[data-testid="cup-win-chance"]').allInnerTexts();
      const total = wins.reduce((n, x) => n + (x === "–" ? 0 : x.startsWith("<") ? 0.05 : parseFloat(x)), 0);
      assert.ok(total > 90 && total < 110, `win chances sum to ${total}%`);
      await p.close();

      // Phone: no horizontal scroll; header menu lists the cup under England.
      const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await phone.goto(`${BASE_URL}/en/fa-cup`);
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
      await phone.close();
    });

    await step("Copa do Brasil: two-legged ties with aggregate, waiting rounds, neutral final", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/copa-do-brasil`);
      const bar = p.locator('[data-testid="round-bar"] button');
      assert.equal(await bar.count(), 9);
      assert.match((await bar.nth(5).innerText()).split("\n")[0], /Round of 16/);
      const ties = p.locator('[data-testid="cup-tie"]');
      assert.equal(await ties.count(), 14, "14 first-round ties");
      assert.match(await p.locator('[data-testid="round-grid"]').innerText(), /\bB\b/, "Série B tags");
      await p.getByRole("button", { name: "Simulate to the final" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      // Fifth round: two legs, the second at the other club, and the aggregate.
      await bar.nth(4).click();
      assert.equal(await ties.count(), 16);
      const first = ties.first();
      assert.equal(await first.getAttribute("data-legs"), "2");
      const legs = await first.locator('[data-testid="match-row"]').allInnerTexts();
      assert.match(legs[0], /1st leg/);
      assert.match(legs[1], /2nd leg/);
      assert.match(await first.locator('[data-testid="cup-aggregate"]').innerText(), /Aggregate: .+ \d+–\d+ /);
      const fifthHeights = await ties.evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))]);
      assert.equal(fifthHeights.length, 1, `equal two-legged card heights: ${fifthHeights.join(", ")}`);
      // Bracket: two-legged quarter- and semi-finals, a single neutral final.
      await bar.nth(8).click();
      const bracketTies = p.locator('[data-testid="cup-bracket"] [data-testid="cup-tie"]');
      assert.deepEqual(await bracketTies.evaluateAll((els) => els.map((e) => e.dataset.legs)), ["2", "2", "2", "2", "2", "2", "1"]);
      assert.match(await p.locator('[data-testid="cup-bracket"]').innerText(), /Mané Garrincha/);
      assert.match(await p.locator('[data-testid="champion"]').innerText(), /Copa do Brasil \d{4} winner/);
      assert.ok(!(await p.locator('[data-testid="simulated-draw-note"]').isVisible()), "the final isn't a draw");
      await p.close();
    });

    await step("Copa del Rey: two-legged qualifier, lower club at home, La Cartuja final", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/copa-del-rey`);
      const bar = p.locator('[data-testid="round-bar"] button');
      assert.deepEqual(
        (await bar.allInnerTexts()).map((x) => x.split("\n")[0].replace(/\s*✓$/, "").trim()),
        ["Qualifying round", "First Round", "Second Round", "Round of 32", "Round of 16", "Quarter-finals", "Semi-finals", "Final"],
      );
      assert.equal(await p.locator('[data-testid="cup-tie"]').first().getAttribute("data-legs"), "2");
      await p.getByRole("button", { name: "Simulate to the final" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      await bar.nth(7).click();
      const legs = await p.locator('[data-testid="cup-bracket"] [data-testid="cup-tie"]').evaluateAll((els) => els.map((e) => e.dataset.legs));
      assert.deepEqual(legs, ["1", "1", "1", "1", "2", "2", "1"]);
      assert.match(await p.locator('[data-testid="cup-bracket"]').innerText(), /La Cartuja/);
      // Spain's menu: La Liga, Segunda División, Copa del Rey.
      const menu = p.locator('[data-testid="league-menu"]');
      await openContinent(menu, "Europe");
      assert.deepEqual((await menu.locator("#menu-es a").allInnerTexts()).map((x) => x.trim()), ["La Liga", "Segunda División"]);
      await p.close();
    });

    await step("Coppa Italia: fixed bracket from the round of 16, two-legged semis, Olimpico final", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/coppa-italia`);
      const bar = p.locator('[data-testid="round-bar"] button');
      assert.deepEqual(
        (await bar.allInnerTexts()).map((x) => x.split("\n")[0].replace(/\s*✓$/, "").trim()),
        ["Preliminary round", "First Round", "Second Round", "Round of 16", "Quarter-finals", "Semi-finals", "Final"],
      );
      const ties = p.locator('[data-testid="cup-tie"]');
      assert.equal(await ties.count(), 4, "4 preliminary-round ties");
      // Up to the round of 16, then the quarter-finals list the fixed pairings before anyone's through.
      for (let i = 0; i < 3; i++) await p.getByRole("button", { name: "Simulate round" }).click();
      await bar.nth(3).click();
      assert.equal(await ties.count(), 8);
      await bar.nth(4).click();
      const pairings = (i) => p.locator('[data-testid="bracket-round"]').nth(i).locator('[data-testid="bracket-pairings"] li').allInnerTexts();
      assert.equal((await pairings(0)).length, 4, "fixed quarter-final pairings listed");
      assert.equal((await pairings(1)).length, 2, "semi-finals: each side's four clubs");
      assert.equal((await pairings(1))[0].split(" / ").length, 7, "4 + 4 clubs, joined by 'v'");
      assert.deepEqual(await pairings(2), ["Winner of SF 1 v Winner of SF 2"]);
      assert.match((await bar.nth(4).innerText()), /Fixed bracket/);
      // The bracket: quarter-final i is between the winners of round-of-16 ties 2i and 2i+1, no draw.
      await p.getByRole("button", { name: "Simulate to the final" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      await bar.nth(3).click();
      const r16Winners = await ties.evaluateAll((els) => els.map((e) => e.dataset.winner));
      await bar.nth(6).click();
      const column = (i) => p.locator('[data-testid="bracket-round"]').nth(i).locator('[data-testid="cup-tie"]').evaluateAll((els) => els.map((e) => ({ home: e.dataset.home, away: e.dataset.away, winner: e.dataset.winner, legs: e.dataset.legs })));
      const [qf, sf, fin] = [await column(0), await column(1), await column(2)];
      assert.deepEqual(qf.flatMap((t) => [t.home, t.away]), r16Winners, "quarter-finals follow the bracket");
      assert.deepEqual(sf.flatMap((t) => [t.home, t.away]), qf.map((t) => t.winner), "semi-finals follow the bracket");
      assert.deepEqual([fin[0].home, fin[0].away], sf.map((t) => t.winner));
      assert.deepEqual([...qf, ...sf, ...fin].map((t) => t.legs), ["1", "1", "1", "1", "2", "2", "1"]);
      assert.match(await p.locator('[data-testid="cup-bracket"]').innerText(), /Stadio Olimpico/);
      assert.match(await p.locator('[data-testid="champion"]').innerText(), /Coppa Italia \d{4}\/\d{2} winner/);
      assert.ok(!(await p.locator('[data-testid="simulated-draw-note"]').isVisible()), "no draw in a fixed bracket");
      // Italy's menu: Serie A, Serie B, Coppa Italia.
      const menu = p.locator('[data-testid="league-menu"]');
      await openContinent(menu, "Europe");
      assert.deepEqual((await menu.locator("#menu-it a").allInnerTexts()).map((x) => x.trim()), ["Serie A", "Serie B"]);
      await p.close();
    });

    await step("DFB-Pokal: single games, amateurs at home to professional clubs, Berlin final", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/dfb-pokal`);
      const bar = p.locator('[data-testid="round-bar"] button');
      assert.deepEqual(
        (await bar.allInnerTexts()).map((x) => x.split("\n")[0].replace(/\s*✓$/, "").trim()),
        ["First Round", "Second Round", "Round of 16", "Quarter-finals", "Semi-finals", "Final"],
      );
      const ties = p.locator('[data-testid="cup-tie"]');
      assert.equal(await ties.count(), 32, "32 first-round ties");
      assert.match(await p.locator('[data-testid="round-grid"]').innerText(), /\b2BL\b/, "2. Bundesliga tags");
      await p.getByRole("button", { name: "Simulate to the final" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      await bar.nth(2).click();
      assert.equal(await ties.count(), 8, "round of 16 drawn");
      await bar.nth(5).click();
      const legs = await p.locator('[data-testid="cup-bracket"] [data-testid="cup-tie"]').evaluateAll((els) => els.map((e) => e.dataset.legs));
      assert.deepEqual(legs, ["1", "1", "1", "1", "1", "1", "1"]);
      assert.match(await p.locator('[data-testid="cup-bracket"]').innerText(), /Olympiastadion Berlin/);
      assert.match(await p.locator('[data-testid="champion"]').innerText(), /DFB-Pokal \d{4}\/\d{2} winner/);
      const menu = p.locator('[data-testid="league-menu"]');
      await openContinent(menu, "Europe");
      assert.deepEqual((await menu.locator("#menu-de a").allInnerTexts()).map((x) => x.trim()), ["Bundesliga", "2. Bundesliga"]);
      await p.close();
    });

    await step("Coupe de France: the seventh and eighth rounds, the Ligue 1 clubs in the round of 64, a club two divisions below at home, Stade de France final", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/coupe-de-france`);
      const bar = p.locator('[data-testid="round-bar"] button');
      assert.deepEqual(
        (await bar.allInnerTexts()).map((x) => x.split("\n")[0].replace(/\s*✓$/, "").trim()),
        ["Seventh Round", "Eighth Round", "Round of 64", "Round of 32", "Round of 16", "Quarter-finals", "Semi-finals", "Final"],
      );
      const ties = p.locator('[data-testid="cup-tie"]');
      assert.equal(await ties.count(), 92, "92 seventh-round ties");
      assert.match(await p.locator('[data-testid="round-grid"]').innerText(), /\bL2\b/, "Ligue 2 tags");
      assert.match(await p.locator("main").innerText(), /straight to penalties/i);
      await p.getByRole("button", { name: "Simulate to the final" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      await bar.nth(2).click();
      assert.equal(await ties.count(), 32, "round of 64 drawn");
      assert.match(await p.locator('[data-testid="round-grid"]').innerText(), /\bL1\b/, "the Ligue 1 clubs are in");
      await bar.nth(7).click();
      assert.match(await p.locator('[data-testid="cup-bracket"]').innerText(), /Stade de France/);
      assert.match(await p.locator('[data-testid="champion"]').innerText(), /Coupe de France \d{4}\/\d{2} winner/);
      const menu = p.locator('[data-testid="league-menu"]');
      await openContinent(menu, "Europe");
      assert.deepEqual((await menu.locator("#menu-fr a").allInnerTexts()).map((x) => x.trim()), ["Ligue 1", "Ligue 2"]);
      await p.close();
      // PT and ES: the round names.
      const pt = await browser.newPage();
      await pt.goto(`${BASE_URL}/pt/coupe-de-france`);
      assert.match(await pt.locator('[data-testid="round-bar"]').innerText(), /Sétima fase[\s\S]*Oitava fase[\s\S]*32 avos de final/);
      await pt.goto(`${BASE_URL}/es/coupe-de-france`);
      assert.match(await pt.locator('[data-testid="round-bar"]').innerText(), /Séptima ronda[\s\S]*Octava ronda[\s\S]*Treintaidosavos de final/);
      await pt.close();
    });

    await step("Copa Argentina: 64 clubs on a fixed bracket, every game at a neutral ground, straight to penalties", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/copa-argentina`);
      const bar = p.locator('[data-testid="round-bar"] button');
      assert.deepEqual(
        (await bar.allInnerTexts()).map((x) => x.split("\n")[0].replace(/\s*✓$/, "").trim()),
        ["Round of 64", "Round of 32", "Round of 16", "Quarter-finals", "Semi-finals", "Final"],
      );
      const ties = p.locator('[data-testid="cup-tie"]');
      assert.equal(await ties.count(), 32, "32 round-of-64 ties");
      assert.match(await p.locator('[data-testid="round-grid"]').innerText(), /\b(LP|PN)\b/, "Liga Profesional and Primera Nacional tags");
      assert.match(await p.locator("main").innerText(), /straight to penalties/i);
      assert.match(await p.locator("main").innerText(), /fixed bracket/i);
      await p.getByRole("button", { name: "Simulate to the final" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      // The bracket: each round's ties are between the winners of neighbouring ties.
      await bar.nth(0).click();
      const r64Winners = await ties.evaluateAll((els) => els.map((e) => e.dataset.winner));
      await bar.nth(1).click();
      const r32 = await ties.evaluateAll((els) => els.map((e) => [e.dataset.home, e.dataset.away]));
      assert.deepEqual(r32.flat(), r64Winners, "the round of 32 follows the bracket");
      assert.match(await p.locator('[data-testid="champion"]').innerText(), /Copa Argentina \d{4} winner/);
      const menu = p.locator('[data-testid="league-menu"]');
      await openContinent(menu, "South America");
      assert.deepEqual((await menu.locator("#menu-ar a").allInnerTexts()).map((x) => x.trim()), ["Liga Profesional", "Primera Nacional"]);
      await p.close();
    });

    await step("Champions League: 36-club league phase, knockout phase to the final, win chances", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/champions-league`);
      const rows = p.locator('[data-testid="standings-row"]');
      assert.equal(await rows.count(), 36);
      const zones = await rows.evaluateAll((r) => r.map((x) => x.dataset.zone));
      assert.deepEqual([zones[0], zones[7], zones[8], zones[23], zones[24], zones[35]], ["knockoutRoundOf16", "knockoutRoundOf16", "knockoutPlayoff", "knockoutPlayoff", "eliminated", "eliminated"]);
      const select = p.locator('[data-testid="matchday-select"]');
      const options = await select.locator("option").allInnerTexts();
      assert.equal(options.length, 9, "8 matchdays and the knockout phase");
      assert.equal(options.at(-1), "Knockout phase");
      assert.equal(await p.locator('[data-testid="fixtures"] [data-testid="match-row"]').count(), 18, "18 games a matchday");
      // Before the league phase ends: projected pairings by position.
      await select.selectOption({ label: "Knockout phase" });
      const rounds = p.locator('[data-testid="playoff-round"]');
      assert.equal(await rounds.count(), 1, "one knockout round at a time");
      assert.match(await rounds.first().innerText(), /9th place[\s\S]*24th place/);
      // Simulate the league phase and the whole knockout phase.
      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      assert.match(await p.locator('[data-testid="champion"]').textContent(), /Champions League/);
      await p.locator('[data-testid="knockout-draw-note"]').waitFor();
      assert.match(await p.locator('[data-testid="playoff"]').innerText(), /Metropolitano/);
      // One round at a time: the final is shown once everything is decided; each tab has its ties.
      const tabs = p.locator('[data-testid="knockout-rounds"] button');
      assert.deepEqual(await tabs.evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-label"))), ["League phase", "Knockout play-off", "Round of 16", "Quarter-finals", "Semi-finals", "Final"]);
      const perRound = [];
      for (let i = 0; i < 5; i++) {
        await tabs.nth(i + 1).click();
        perRound.push(await p.locator('[data-testid="playoff-tie"]').count());
      }
      assert.deepEqual(perRound, [8, 8, 4, 2, 1]);
      // Chances: top 8, top 24, final and win columns; win chances add up to about 100%.
      await p.getByRole("button", { name: "Reset" }).click();
      await p.getByRole("button", { name: "Reset predictions" }).click();
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="win-chance"]').first().waitFor({ timeout: 90000 });
      const wins = await p.locator('[data-testid="win-chance"]').allInnerTexts();
      assert.equal(wins.length, 36);
      const total = wins.reduce((n, x) => n + (x === "–" ? 0 : x.startsWith("<") ? 0.05 : parseFloat(x)), 0);
      assert.ok(total > 90 && total < 110, `win chances sum to ${total}%`);
      await p.close();
    });

    await step("Copa Libertadores: eight group tables, knockout seeded from the groups, win chances", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/copa-libertadores`);
      const rows = p.locator('[data-testid="standings-row"]');
      assert.equal(await rows.count(), 4, "one group at a time");
      assert.deepEqual(await rows.evaluateAll((r) => r.map((x) => x.dataset.zone)), ["knockoutRoundOf16", "knockoutRoundOf16", "sudamericana", "eliminated"]);
      const groups = p.locator('[data-testid="group-switch"] button');
      assert.deepEqual(await groups.allInnerTexts(), ["Group A", "B", "C", "D", "E", "F", "G", "H"]);
      const groupA = await rows.allInnerTexts();
      await p.getByRole("button", { name: "Group C" }).click();
      await p.waitForFunction((before) => document.querySelector('[data-testid="standings-row"]')?.textContent !== before, groupA[0]);
      assert.deepEqual(await groups.allInnerTexts(), ["A", "B", "Group C", "D", "E", "F", "G", "H"]);
      const options = await p.locator('[data-testid="matchday-select"] option').allInnerTexts();
      assert.equal(options.length, 7, "6 matchdays and the knockout phase");
      // Before the groups end: the round of 16 is projected by seed (1st v 16th…).
      await p.locator('[data-testid="matchday-select"]').selectOption({ label: "Knockout phase" });
      assert.deepEqual(await p.locator('[data-testid="knockout-rounds"] button').evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-label"))), ["Group stage", "Round of 16", "Quarter-finals", "Semi-finals", "Final"]);
      assert.match(await p.locator('[data-testid="playoff-round"]').innerText(), /1st place[\s\S]*16th place/);
      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      assert.match(await p.locator('[data-testid="champion"]').textContent(), /Copa Libertadores/);
      assert.match(await p.locator('[data-testid="playoff"]').innerText(), /Estadio Centenario/);
      // Every group's top two are in the round of 16.
      await p.locator('[data-testid="knockout-rounds"] button', { hasText: "Round of 16" }).click();
      assert.equal(await p.locator('[data-testid="playoff-tie"]').count(), 8);
      await p.getByRole("button", { name: "Reset" }).click();
      await p.getByRole("button", { name: "Reset predictions" }).click();
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="win-chance"]').first().waitFor({ timeout: 90000 });
      assert.match(await p.locator('[data-testid="chances"] thead').textContent(), /Top 2/);
      await p.close();
    });

    await step("Copa Sudamericana: group winners to the round of 16, runners-up to the play-off", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/copa-sudamericana`);
      const rows = p.locator('[data-testid="standings-row"]');
      assert.deepEqual(await rows.evaluateAll((r) => r.map((x) => x.dataset.zone)), ["knockoutRoundOf16", "knockoutPlayoff", "eliminated", "eliminated"]);
      await p.locator('[data-testid="matchday-select"]').selectOption({ label: "Knockout phase" });
      assert.deepEqual(await p.locator('[data-testid="knockout-rounds"] button').evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-label"))), ["Group stage", "Knockout play-off", "Round of 16", "Quarter-finals", "Semi-finals", "Final"]);
      assert.match(await p.locator('[data-testid="playoff"]').innerText(), /Copa Libertadores/);
      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      assert.match(await p.locator('[data-testid="champion"]').textContent(), /Copa Sudamericana/);
      // Round of 16: the eight group winners against the eight play-off winners.
      await p.locator('[data-testid="knockout-rounds"] button', { hasText: "Round of 16" }).click();
      assert.equal(await p.locator('[data-testid="playoff-tie"]').count(), 8);
      await p.getByRole("button", { name: "Reset" }).click();
      await p.getByRole("button", { name: "Reset predictions" }).click();
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="win-chance"]').first().waitFor({ timeout: 90000 });
      assert.match(await p.locator('[data-testid="chances"] thead').textContent(), /1st[\s\S]*Top 2[\s\S]*Final[\s\S]*Win/);
      await p.close();
    });

    await step("Argentina: two zones, cross-zone play-offs to a neutral final, title chances", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/argentina-primera-division`);
      const rows = p.locator('[data-testid="standings-row"]');
      assert.equal(await rows.count(), 15, "one zone at a time");
      const zones = await rows.evaluateAll((r) => r.map((x) => x.dataset.zone));
      assert.deepEqual(zones.slice(7, 9), ["titlePlayoffs", ""]);
      assert.deepEqual(await p.locator('[data-testid="group-switch"] button').allInnerTexts(), ["Zone A", "Zone B"]);
      const options = await p.locator('[data-testid="matchday-select"] option').allInnerTexts();
      assert.equal(options.length, 17, "16 rounds and the play-offs");
      await p.locator('[data-testid="matchday-select"]').selectOption({ label: "Play-off" });
      const first = p.locator('[data-testid="playoff-round"]').first();
      assert.match(await first.innerText(), /1st in Zone A[\s\S]*8th in Zone B/);
      assert.match(await p.locator('[data-testid="playoff"]').innerText(), /Winner 1A\/8B\/4B\/5A|Winner 1A\/4B\/5A\/8B/);
      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      assert.match(await p.locator('[data-testid="playoff"]').innerText(), /neutral ground/);
      await p.getByRole("button", { name: "Reset" }).click();
      await p.getByRole("button", { name: "Reset predictions" }).click();
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="win-chance"]').first().waitFor({ timeout: 90000 });
      assert.match(await p.locator('[data-testid="chances"] thead').textContent(), /Playoffs[\s\S]*Win/);
      await p.getByRole("tab", { name: "Table" }).click();

      // Apertura · Clausura · Annual table: the current tournament first.
      const switcher = p.locator('[data-testid="tournament-switch"] button');
      assert.deepEqual(await switcher.allInnerTexts(), ["Apertura", "Clausura", "Annual table"]);
      assert.equal(await switcher.nth(1).getAttribute("aria-pressed"), "true");
      // The earlier tournament: every game played.
      await switcher.nth(0).click();
      await p.locator('[data-testid="matchday-select"]').waitFor();
      assert.equal(await p.locator('[data-testid="matchday-select"] option').count(), 17);
      // …in the same Zones A and B as the current tournament, with its play-off seeded across them.
      assert.deepEqual(await p.locator('[data-testid="group-switch"] button').allInnerTexts(), ["Zone A", "Zone B"]);
      assert.equal(await rows.count(), 15);
      await p.locator('[data-testid="matchday-select"]').selectOption({ label: "Play-off" });
      assert.doesNotMatch(await p.locator('[data-testid="playoff"]').innerText(), /in Zone A|The pairings are set/, "the zones are complete: real clubs, not slots");
      await p.locator('[data-testid="matchday-select"]').selectOption({ index: 0 });
      const played = async () => (await rows.evaluateAll((r) => r.map((x) => Number(x.children[2].textContent)))).reduce((a, b) => a + b, 0);
      // The annual table: all 30 clubs; the Apertura champion (sample: club 1) is in the
      // Libertadores already, so the places pass down; the last club goes down.
      await switcher.nth(2).click();
      await p.locator('[data-testid="qualified-note"]').waitFor();
      assert.equal(await rows.count(), 30);
      const annualZones = await rows.evaluateAll((r) => r.map((x) => x.dataset.zone));
      assert.equal(annualZones.filter((z) => z === "libertadores").length, 4, "champion + top 3");
      assert.equal(annualZones.filter((z) => z === "sudamericana").length, 6);
      assert.equal(annualZones[29], "relegation");
      assert.equal(await p.locator('[data-testid="qualified-tag"]').count(), 1);
      assert.match(await p.locator('[data-testid="qualified-note"]').innerText(), /Apertura champion/);
      // The annual table shares the Clausura's predictions.
      const before = await played();
      await switcher.nth(1).click();
      await p.getByRole("button", { name: "Simulate matchday" }).click();
      await switcher.nth(2).click();
      await p.locator('[data-testid="qualified-note"]').waitFor();
      assert.ok((await played()) > before, "a Clausura prediction counts in the annual table");
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="libertadores-chance"]').first().waitFor({ timeout: 90000 });
      assert.match(await p.locator('[data-testid="chances"] thead').textContent(), /Libertadores[\s\S]*Sudamericana[\s\S]*Relegation/);
      await p.close();
    });

    await step("Primera Nacional: two zones, the zone winners' final and the Reducido, champion and promotion chances", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/argentina-primera-nacional`);
      const rows = p.locator('[data-testid="standings-row"]');
      assert.equal(await rows.count(), 18, "one zone at a time");
      const zones = await rows.evaluateAll((r) => r.map((x) => x.dataset.zone));
      assert.deepEqual([zones[0], zones[1], zones[7], zones[8], zones[16], zones[17]], ["promotionFinal", "promotionPlayoff", "promotionPlayoff", "", "relegation", "relegation"]);
      assert.deepEqual(await p.locator('[data-testid="group-switch"] button').allInnerTexts(), ["Zone A", "Zone B"]);
      assert.match(await p.locator('[data-testid="league-facts"]').textContent(), /one-off final[\s\S]*Reducido/); // in the Info & FAQ tab (issue #257)
      const options = await p.locator('[data-testid="matchday-select"] option').allInnerTexts();
      assert.equal(options.length, 37, "36 rounds and the play-offs");
      // Before the zones are complete: slots by zone place, the final's loser joining the Reducido's second round.
      await p.locator('[data-testid="matchday-select"]').selectOption({ label: "Play-off" });
      const playoff = p.locator('[data-testid="playoff"]');
      const roundsText = await p.locator('[data-testid="playoff-round"]').allInnerTexts();
      assert.match(roundsText[0], /^Final[\s\S]*1st in Zone A[\s\S]*1st in Zone B/i);
      assert.match(roundsText[1], /^Reducido: first round[\s\S]*2nd in Zone A[\s\S]*8th in Zone B/i);
      assert.match(roundsText[2], /^Reducido: second round[\s\S]*Final loser/i);
      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      assert.match(await playoff.innerText(), /neutral ground/);
      assert.match(await playoff.innerText(), /wins the Primera Nacional! .+ goes up to Liga Profesional\./);
      // Two clubs go up: the champion and the Reducido's winner.
      const promoted = p.locator('[data-testid="promoted-team"]');
      assert.equal(await promoted.count(), 2);
      assert.match(await promoted.nth(0).innerText(), /Champion/);
      assert.match(await promoted.nth(1).innerText(), /Play-off winner/);
      assert.notEqual(await promoted.nth(0).innerText(), await promoted.nth(1).innerText());
      assert.ok((await p.locator('[data-testid="champion-team"]').innerText()).includes((await promoted.nth(0).innerText()).split("\n")[0].trim()));
      await p.getByRole("button", { name: "Reset" }).click();
      await p.getByRole("button", { name: "Reset predictions" }).click();
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="promoted-chance"]').first().waitFor({ timeout: 90000 });
      assert.match(await p.locator('[data-testid="chances"] thead').textContent(), /1st place[\s\S]*Reducido[\s\S]*Relegation[\s\S]*Champion[\s\S]*Promoted/);
      await p.close();
    });

    await step("Colombia, Uruguay, Paraguay: tournaments of the year and the annual table", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const rows = p.locator('[data-testid="standings-row"]');
      const switcher = p.locator('[data-testid="tournament-switch"] button');
      for (const [slug, names, clubs, title] of [ // Colombia, Uruguay, Paraguay and Peru
        ["colombia-primera-a", ["Apertura", "Finalización", "Reclassification"], 20, "titlePlayoffs"],
        ["uruguay-primera-division", ["Apertura", "Intermedio", "Clausura", "Annual table"], 16, "title"],
        ["paraguay-primera-division", ["Apertura", "Clausura", "Cumulative table"], 12, "title"],
        ["peru-liga-1", ["Apertura", "Clausura", "Cumulative table"], 18, "title"],
      ]) {
        await p.goto(`${BASE_URL}/en/${slug}`);
        assert.deepEqual(await switcher.allInnerTexts(), names, slug);
        assert.equal(await rows.count(), clubs, slug);
        assert.equal(await rows.first().getAttribute("data-zone"), title, slug);
        // The annual table: every club, Libertadores and Sudamericana places, a note on the rules.
        await switcher.last().click();
        await p.locator('[data-testid="qualified-note"]').waitFor();
        assert.equal(await rows.count(), clubs, `${slug} annual`);
        const zones = await rows.evaluateAll((r) => r.map((x) => x.dataset.zone));
        assert.ok(zones.includes("libertadores") && zones.includes("sudamericana"), slug);
        assert.doesNotMatch(await p.locator('[data-testid="qualified-note"]').innerText(), /Copa Argentina/, `${slug}: its own note`);
      }
      // Colombia: two-legged play-offs straight to penalties; the earlier champion passes its place down.
      await p.goto(`${BASE_URL}/en/colombia-primera-a`);
      await p.locator('[data-testid="matchday-select"]').selectOption({ label: "Play-off" });
      assert.match(await p.locator('[data-testid="playoff"]').innerText(), /1st place × 8th place[\s\S]*straight to penalties/);
      await switcher.last().click();
      assert.equal(await p.locator('[data-testid="qualified-tag"]').count(), 1);
      await p.close();
    });

    await step("Liga MX: 18 clubs, Liguilla with the better-placed club through on a level aggregate", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/liga-mx`);
      const rows = p.locator('[data-testid="standings-row"]');
      assert.equal(await rows.count(), 18);
      const zones = await rows.evaluateAll((r) => r.map((x) => x.dataset.zone));
      assert.deepEqual([zones[0], zones[7], zones[8]], ["titlePlayoffs", "titlePlayoffs", ""]);
      await p.locator('[data-testid="matchday-select"]').selectOption({ label: "Play-off" });
      const liguilla = p.locator('[data-testid="playoff"]');
      assert.match(await liguilla.innerText(), /1st place × 8th place[\s\S]*goes through if the aggregate is level/);
      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      assert.match(await p.locator('[data-testid="champion"]').innerText(), /Liga MX/);
      assert.equal(await p.locator('[data-testid="playoff-tie"]').count(), 4 + 2 + 1);
      await p.close();
    });

    await step("Ecuador: the first stage, then title, middle and relegation groups as their own tables and rounds", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/ecuador-ligapro`);
      const groups = p.locator('[data-testid="group-switch"] button');
      const zones = () => p.locator('[data-testid="standings-row"]').evaluateAll((r) => r.map((x) => x.dataset.zone));
      // Sample data: the first stage isn't over. Its table shows first, the groups with places standing in.
      assert.deepEqual(await groups.allInnerTexts(), ["First stage", "Title hexagonal", "Quadrangular", "Relegation hexagonal"]);
      assert.equal(await groups.nth(0).getAttribute("aria-pressed"), "true");
      const before = await zones();
      assert.deepEqual([before[0], before[5], before[6], before[9], before[10], before[15]], ["splitTitle", "splitTitle", "splitMiddle", "splitMiddle", "splitRelegation", "splitRelegation"]);
      await groups.nth(2).click();
      await p.waitForFunction(() => document.querySelectorAll('[data-testid="standings-row"]').length === 4);
      assert.match(await p.locator('[data-testid="standings"]').innerText(), /7th place/);
      // Simulating the season fills them in.
      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.waitForFunction(() => !/7th place/.test(document.querySelector('[data-testid="standings"]')?.textContent ?? ""));
      assert.deepEqual(await zones(), ["sudamericana", "", "", ""]);
      await groups.nth(1).click();
      await p.waitForFunction(() => document.querySelectorAll('[data-testid="standings-row"]').length === 6);
      assert.deepEqual((await zones()).slice(0, 4), ["title", "libertadores", "libertadoresQualifying", "sudamericana"]);
      await groups.nth(3).click();
      await p.waitForFunction(() => document.querySelectorAll('[data-testid="standings-row"]').length === 6 && document.querySelector('[data-testid="standings-row"]')?.dataset.zone === "");
      assert.deepEqual(await zones(), ["", "", "", "", "relegation", "relegation"]);
      // Chances: per group; no "1st place" in the relegation group.
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="chances"] tbody tr').first().waitFor({ timeout: 90000 });
      assert.doesNotMatch(await p.locator('[data-testid="chances"] thead').textContent(), /1st place|Title/);
      await groups.nth(0).click();
      await p.waitForFunction(() => /Title/.test(document.querySelector('[data-testid="chances"] thead')?.textContent ?? ""));
      await p.close();
    });

    await step("Saudi Pro League: Asian places, the AFC Champions League wording and chances", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/saudi-pro-league`);
      const zones = await p.locator('[data-testid="standings-row"]').evaluateAll((r) => r.map((x) => x.dataset.zone));
      assert.equal(zones.length, 18);
      assert.deepEqual(
        [zones[0], zones[3], zones[4], zones[5], zones[6], zones[7], zones[8], zones[15], zones[17]],
        ["aclElite", "aclElite", "aclEliteQualifying", "aclTwo", "gulfClub", "gulfClub", "", "relegation", "relegation"],
      );
      const text = await p.locator("main").innerText();
      assert.match(text, /AFC Champions League/);
      assert.doesNotMatch(text, /Europe and relegation|Copa Libertadores and relegation/);
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="acl-chance"]').first().waitFor({ timeout: 90000 });
      await p.close();
    });

    await step("J1 League, Scottish Premiership, Süper Lig, Pro League and Super League Greece: zones, menus", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const zonesOf = () => p.locator('[data-testid="standings-row"]').evaluateAll((r) => r.map((x) => x.dataset.zone));
      await p.goto(`${BASE_URL}/en/j1-league`);
      const j1 = await zonesOf();
      assert.equal(j1.length, 20);
      assert.deepEqual([j1[0], j1[1], j1[2], j1[3], j1[17], j1[19]], ["aclElite", "aclElite", "aclEliteQualifying", "", "relegation", "relegation"]);
      assert.match(await p.locator("main").innerText(), /AFC Champions League/);
      await p.goto(`${BASE_URL}/en/scottish-premiership`);
      const sco = await zonesOf();
      assert.equal(sco.length, 12);
      assert.deepEqual([sco[0], sco[1], sco[2], sco[3], sco[10], sco[11]], ["championsLeague", "championsLeagueQualifying", "europaLeague", "conferenceLeague", "relegationPlayoff", "relegation"]);
      const menu = p.locator('[data-testid="league-menu"]');
      await openContinent(menu, "Europe");
      assert.deepEqual((await menu.locator("#menu-gb-sct a").allInnerTexts()).map((x) => x.trim()), ["Scottish Premiership"]);
      assert.deepEqual((await menu.locator("#menu-tr a").allInnerTexts()).map((x) => x.trim()), ["Süper Lig"]);
      assert.deepEqual((await menu.locator("#menu-be a").allInnerTexts()).map((x) => x.trim()), ["Pro League"]);
      assert.deepEqual((await menu.locator("#menu-gr a").allInnerTexts()).map((x) => x.trim()), ["Super League Greece"]);
      assert.deepEqual((await menu.locator("#menu-at a").allInnerTexts()).map((x) => x.trim()), ["Austrian Bundesliga"]);
      await p.keyboard.press("Escape");
      await p.goto(`${BASE_URL}/en/super-lig`);
      const tsl = await zonesOf();
      assert.equal(tsl.length, 18);
      assert.deepEqual([tsl[0], tsl[1], tsl[2], tsl[3], tsl[4], tsl[15], tsl[17]], ["championsLeague", "championsLeagueQualifying", "europaLeague", "conferenceLeague", "", "relegation", "relegation"]);
      await p.goto(`${BASE_URL}/en/belgian-pro-league`);
      const bpl = await zonesOf();
      assert.equal(bpl.length, 18);
      assert.deepEqual([bpl[0], bpl[1], bpl[2], bpl[3], bpl[4], bpl[15], bpl[16], bpl[17]], ["championsLeague", "championsLeagueQualifying", "europaLeague", "conferenceLeague", "", "", "relegation", "relegation"]);
      await p.close();
    });

    await step("Super League Greece: the regular season, then the play-offs as their own tables and rounds", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const zonesOf = () => p.locator('[data-testid="standings-row"]').evaluateAll((r) => r.map((x) => x.dataset.zone));
      const rowTexts = () => p.locator('[data-testid="standings-row"]').allInnerTexts();
      const playedOf = (text) => Number(text.split(/\s+/).find((x, i, all) => i > 1 && /^\d+$/.test(x) && !/^\d+$/.test(all[i - 1] ?? "")));
      await p.goto(`${BASE_URL}/en/greek-super-league`);
      const gsl = p.locator('[data-testid="group-switch"] button');
      const select = p.locator('[data-testid="matchday-select"]');
      // From the start: the regular season first, then the three groups.
      assert.deepEqual(await gsl.allInnerTexts(), ["Regular season", "Championship play-offs", "Europe play-offs", "Relegation play-outs"]);
      assert.equal(await gsl.nth(0).getAttribute("aria-pressed"), "true");
      const before = await zonesOf();
      assert.deepEqual([before[0], before[3], before[4], before[7], before[8], before[13]], ["championshipPlayoffs", "championshipPlayoffs", "europePlayoffs", "europePlayoffs", "relegationPlayouts", "relegationPlayouts"]);
      // Rounds: 26 matchdays, then each group's own.
      const options = (await select.locator("option").allInnerTexts()).map((x) => x.trim());
      assert.equal(options.length, 26 + 6 + 6 + 10);
      assert.equal(options[25], "Matchday 26");
      assert.deepEqual([options[26], options[31], options[32], options[38], options[47]], ["Championship play-offs 1", "Championship play-offs 6", "Europe play-offs 1", "Relegation play-outs 1", "Relegation play-outs 10"]);
      // Before the regular season ends, places stand in for the clubs.
      await gsl.nth(1).click();
      await p.waitForFunction(() => document.querySelectorAll('[data-testid="standings-row"]').length === 4);
      assert.match((await rowTexts())[0], /1st place/);
      assert.deepEqual(await zonesOf(), ["title", "championsLeagueQualifying", "europaLeague", "conferenceLeague"]);
      await p.locator('[data-testid="table-note"]').waitFor();
      assert.equal(await select.inputValue(), "1001", "the group's own rounds show");
      assert.match(await p.locator('[data-testid="fixtures-note"]').innerText(), /regular season/);
      assert.match(await p.locator('[data-testid="fixtures"]').innerText(), /1st/);
      assert.ok(await p.getByRole("button", { name: "Simulate matchday" }).isDisabled());
      // Chances before the split: the whole season, no groups.
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="chances"] tbody tr').first().waitFor({ timeout: 90000 });
      assert.match(await p.locator('[data-testid="chances"] thead').textContent(), /Title.*Relegation/s);
      assert.equal(await gsl.count(), 0);
      await p.getByRole("tab", { name: "Table" }).click();
      // Simulating the season fills the groups: their own games only, from the carried points.
      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.waitForFunction(() => !/1st place/.test(document.querySelector('[data-testid="standings"]')?.textContent ?? ""));
      assert.ok((await rowTexts()).every((r) => playedOf(r) === 6), "6 play-off games each");
      assert.equal(await p.locator('[data-testid="carried"]').count(), 4);
      assert.ok(!(await p.getByRole("button", { name: "Simulate matchday" }).isDisabled()));
      assert.match(await p.locator('[data-testid="fixtures-note"]').innerText(), /after matchday 26/);
      await gsl.nth(2).click();
      await p.waitForFunction(() => document.querySelector('[data-testid="standings-row"]')?.dataset.zone === "conferenceLeague");
      await gsl.nth(3).click();
      await p.waitForFunction(() => document.querySelectorAll('[data-testid="standings-row"]').length === 6);
      assert.deepEqual(await zonesOf(), ["", "", "", "", "relegation", "relegation"]);
      assert.ok((await rowTexts()).every((r) => playedOf(r) === 10), "10 play-out games each");
      assert.equal(await select.inputValue(), "3010", "the play-outs' rounds show");
      // The regular season keeps its own table: 26 games each.
      await gsl.nth(0).click();
      await p.waitForFunction(() => document.querySelectorAll('[data-testid="standings-row"]').length === 14);
      assert.deepEqual(await zonesOf(), before);
      assert.ok((await rowTexts()).every((r) => playedOf(r) === 26));
      assert.equal(await select.inputValue(), "26");
      // The chances are for the groups once they're known.
      await p.getByRole("tab", { name: "Chances" }).click();
      assert.deepEqual(await gsl.allInnerTexts(), ["Championship play-offs", "Europe play-offs", "Relegation play-outs"]);
      await p.getByRole("tab", { name: "Table" }).click();
      // Kept after a reload.
      await p.reload();
      await gsl.first().waitFor();
      // The saved choice is restored once the page has hydrated.
      await p.waitForFunction(() => document.querySelectorAll('[data-testid="group-switch"] button')[1]?.getAttribute("aria-pressed") === "true", null, { timeout: 15_000 }).catch(() => {});
      assert.equal(await gsl.nth(1).getAttribute("aria-pressed"), "true", "the play-offs show first once known");
      assert.ok((await rowTexts()).every((r) => playedOf(r) === 6));
      await p.close();
    });

    await step("Austrian Bundesliga: the regular season, then the championship and qualification groups", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const zonesOf = () => p.locator('[data-testid="standings-row"]').evaluateAll((r) => r.map((x) => x.dataset.zone));
      const playedOf = (text) => Number(text.split(/\s+/).find((x, i, all) => i > 1 && /^\d+$/.test(x) && !/^\d+$/.test(all[i - 1] ?? "")));
      await p.goto(`${BASE_URL}/en/austrian-bundesliga`);
      const tabs = p.locator('[data-testid="group-switch"] button');
      const select = p.locator('[data-testid="matchday-select"]');
      assert.deepEqual(await tabs.allInnerTexts(), ["Regular season", "Championship group", "Qualification group"]);
      const before = await zonesOf();
      assert.deepEqual(before, [...Array(6).fill("championshipGroup"), ...Array(6).fill("qualificationGroup")]);
      const options = (await select.locator("option").allInnerTexts()).map((x) => x.trim());
      assert.equal(options.length, 22 + 10 + 10);
      assert.deepEqual([options[21], options[22], options[32], options[41]], ["Matchday 22", "Championship group 1", "Qualification group 1", "Qualification group 10"]);
      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await tabs.nth(1).click();
      await p.waitForFunction(() => document.querySelectorAll('[data-testid="standings-row"]').length === 6 && !/1st place/.test(document.querySelector('[data-testid="standings"]')?.textContent ?? ""));
      assert.deepEqual(await zonesOf(), ["title", "championsLeagueQualifying", "conferenceLeague", "conferenceLeaguePlayoff", "conferenceLeaguePlayoff", ""]);
      assert.ok((await p.locator('[data-testid="standings-row"]').allInnerTexts()).every((r) => playedOf(r) === 10), "10 group games each");
      // Points carried over in full: a club's carried points are its regular-season points.
      await tabs.nth(0).click();
      await p.waitForFunction(() => document.querySelectorAll('[data-testid="standings-row"]').length === 12);
      const leader = (await p.locator('[data-testid="standings-row"]').first().locator('[data-testid="points"]').innerText()).trim();
      await tabs.nth(1).click();
      await p.waitForFunction(() => document.querySelectorAll('[data-testid="carried"]').length === 6);
      const carried = await p.locator('[data-testid="carried"]').allInnerTexts();
      assert.ok(carried.includes(leader), `the regular-season leader's ${leader} points carried over in full`);
      await tabs.nth(2).click();
      await p.waitForFunction(() => document.querySelector('[data-testid="standings-row"]')?.dataset.zone === "conferenceLeaguePlayoff");
      assert.deepEqual(await zonesOf(), ["conferenceLeaguePlayoff", "", "", "", "", "relegation"]);
      await p.close();
    });

    await step("split leagues on a phone: no wider than the screen, short table names", async () => {
      const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      for (const [slug, labels] of [
        ["greek-super-league", ["Regular", "Title", "Europe", "Relegation"]],
        ["ecuador-ligapro", ["1st stage", "Title", "Quadrangular", "Relegation"]],
      ]) {
        await phone.goto(`${BASE_URL}/en/${slug}`);
        const sw = phone.locator('[data-testid="group-switch"]');
        assert.deepEqual((await sw.locator("button").allInnerTexts()).map((x) => x.trim()), labels);
        assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390, `${slug} fits the screen`);
        const box = await sw.boundingBox();
        assert.ok(box.x + box.width <= 390 && (await sw.evaluate((e) => e.scrollWidth <= e.clientWidth)), `${slug}: the table names fit`);
      }
      await phone.close();
    });

    await step("Chile: 16 clubs, Libertadores, Sudamericana and relegation zones", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/chile-primera-division`);
      const zones = await p.locator('[data-testid="standings-row"]').evaluateAll((r) => r.map((x) => x.dataset.zone));
      assert.equal(zones.length, 16);
      assert.deepEqual([zones[0], zones[2], zones[3], zones[5], zones[6], zones[14], zones[15]], ["libertadores", "libertadoresQualifying", "sudamericana", "sudamericana", "", "relegation", "relegation"]);
      assert.match(await p.locator("main").textContent(), /Copa Libertadores and relegation/); // every tab's text (issue #257)
      await p.close();
    });

    await step("MLS: East/West conference tables, playoff zones and chances", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/mls`);
      const rows = p.locator('[data-testid="standings-row"]');
      assert.equal(await rows.count(), 15, "one conference at a time");
      const zones = await rows.evaluateAll((r) => r.map((x) => x.dataset.zone));
      assert.deepEqual(zones.slice(0, 10), [...Array(7).fill("playoffs"), "playoffWildCard", "playoffWildCard", ""]);
      const switcher = p.locator('[data-testid="group-switch"]');
      const east = await rows.allInnerTexts();
      await switcher.getByRole("button", { name: "Western Conference" }).click();
      await p.waitForFunction((before) => document.querySelector('[data-testid="standings-row"]')?.textContent !== before, east[0]);
      const west = await rows.allInnerTexts();
      assert.equal(west.length, 15);
      assert.ok(west.every((r) => !east.includes(r)), "different clubs in the West");
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="playoff-chance"]').first().waitFor({ timeout: 30000 });
      assert.equal(await p.locator('[data-testid="playoff-chance"]').count(), 15);
      assert.match(await p.locator("main").textContent(), /playoff and wild-card places/); // every tab's text (issue #257)
      assert.doesNotMatch(await p.locator("main").textContent(), /relegation/i); // every tab's text (issue #257)
      await p.close();
    });

    await step("MLS Cup playoffs: conference brackets, best-of-three Round One, one champion", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/mls`);
      await p.locator('[data-testid="matchday-select"]').selectOption("-1");
      const playoff = p.locator('[data-testid="playoff"]');
      await playoff.waitFor();
      assert.deepEqual(
        (await playoff.locator('[data-testid="playoff-round"] h3').allInnerTexts()).map((x) => x.trim().toLowerCase()),
        ["wild card", "round one", "conference semifinals", "conference final", "mls cup"],
      );
      const text = await playoff.innerText();
      assert.match(text, /8th in the East × 9th in the East/);
      assert.match(text, /1st in the West × Winner 8\/9 \(West\)/);
      assert.match(text, /Winner 1\/8\/9 \(East\) × Winner 4\/5 \(East\)/);
      assert.match(text, /Single match at the higher seed's ground/);
      assert.match(await p.locator('[data-testid="champion"]').innerText(), /MLS Cup \d{4} champion/);

      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      const results = await playoff.locator('[data-testid="playoff-result"]').allInnerTexts();
      assert.equal(results.length, 2 + 8 + 4 + 2 + 1, "every tie decided");
      const series = results.filter((r) => r.startsWith("Series:"));
      assert.equal(series.length, 8);
      for (const r of series) assert.match(r, /(2–[01]|[01]–2) /, r);
      assert.match(results.at(-1), /wins the MLS Cup!/);
      // A series game's shoot-out goes away once the game has a winner.
      {
        const series = playoff.locator('[data-testid="playoff-tie"]').filter({ hasText: "Best of three" }).nth(2);
        const g1 = series.locator('[data-testid="match-row"]').filter({ hasText: "Game 1" }).first();
        if ((await g1.locator("input").count()) === 0) await g1.getByRole("button").first().click();
        await g1.locator("input").nth(0).fill("2");
        await g1.locator("input").nth(1).fill("2");
        const pens1 = series.locator('[data-testid="match-row"][data-attached="true"]').filter({ hasText: "Game 1: penalties" });
        await pens1.waitFor();
        await pens1.locator("input").nth(0).fill("5");
        await pens1.locator("input").nth(1).fill("4");
        await g1.locator("input").nth(0).fill("3");
        await pens1.waitFor({ state: "detached" });
      }
      // A drawn series game's shoot-out sits right under that game, labelled with it.
      const aSeries = playoff.locator('[data-testid="playoff-tie"]').filter({ hasText: "Best of three" }).first();
      const game2 = aSeries.locator('[data-testid="match-row"]').filter({ hasText: "Game 2" }).first();
      const inputs = game2.locator("input");
      if ((await inputs.count()) === 0) await game2.getByRole("button").first().click();
      await game2.locator("input").first().fill("1");
      await game2.locator("input").last().fill("1");
      const pens = aSeries.locator('[data-testid="match-row"][data-attached="true"]');
      await pens.filter({ hasText: "Game 2: penalties" }).waitFor();
      const order = await aSeries.locator('[data-testid="match-row"]').evaluateAll((rows) => rows.map((r) => (r.dataset.attached ? "pens" : r.innerText.match(/Game \d/)?.[0])));
      assert.equal(order[order.indexOf("Game 2") + 1], "pens", `order: ${order.join(", ")}`);
      await p.close();
    });

    await step("header menu: the nav pills; Leagues by continent with country columns (leagues only), Cups with the cups; no scrollbar", async () => {
      const desktop = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await desktop.goto(`${BASE_URL}/en`);
      const menu = desktop.locator('[data-testid="league-menu"]');
      const modeLinks = ["/en/my-world", "/en/career", "/en/fan-leagues", "/en/quiz", "/en/polls", "/en/head-to-head"];
      assert.deepEqual((await menu.locator(":scope > li > :is(button, a)").allInnerTexts()).map((x) => x.trim()), ["Home", "Leagues", "Cups", "My World", "Career", "Fan Leagues", "Quiz", "Fan Polls", "Head-to-Head"]);
      assert.equal(await menu.getByTestId("nav-polls").getAttribute("href"), "/en/polls");
      assert.equal(await menu.getByTestId("nav-head-to-head").getAttribute("href"), "/en/head-to-head");
      assert.equal(await menu.getByTestId("nav-fan-leagues").getAttribute("href"), "/en/fan-leagues");
      assert.equal(await desktop.locator("footer").getByRole("link", { name: "Fan Leagues" }).getAttribute("href"), "/en/fan-leagues");
      const footerLinks = await desktop.locator("footer a").evaluateAll(links => links.map(link => link.getAttribute("href")));
      assert.deepEqual(footerLinks.filter(href => modeLinks.includes(href)), modeLinks, "footer mode order");
      const overflow = await menu.evaluate((el) => el.scrollWidth - el.clientWidth);
      assert.equal(overflow, 0, "no horizontal scroll in the menu");

      // Leagues opens on hover, at the page's continent (Europe on the home page), the continents on its left.
      await menu.getByTestId("menu-leagues-button").hover();
      const panel = menu.locator('[data-testid="menu-panel"]');
      await panel.waitFor();
      assert.deepEqual((await panel.getByTestId("menu-continent").allInnerTexts()).map((x) => x.trim()), ["Europe", "South America", "North America", "Asia"]);
      assert.equal(await panel.getByRole("button", { name: "Europe", exact: true }).getAttribute("aria-pressed"), "true");
      const columns = (await panel.locator("p").allInnerTexts()).map((x) => x.trim().toLowerCase());
      // Leagues only: the cups and the continental competitions are the Cups menu's.
      assert.deepEqual(columns, ["austria", "belgium", "england", "france", "germany", "greece", "italy", "netherlands", "portugal", "scotland", "spain", "turkey"]);
      assert.equal(await menu.locator("#menu-eu").count(), 0);
      const england = menu.locator("#menu-gb-eng");
      assert.deepEqual((await england.locator("a").allInnerTexts()).map((x) => x.trim()), ["Premier League", "Championship", "League One", "League Two"]);
      // The wide panel stays inside the window.
      const box = await panel.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 1280, `panel within the viewport: ${box.x}–${box.x + box.width}`);
      await england.getByRole("link", { name: "Championship" }).click();
      await desktop.waitForURL(/\/en\/championship$/);
      await openContinent(menu, "South America");
      assert.deepEqual((await menu.locator('[data-testid="menu-panel"] p').allInnerTexts()).map((x) => x.trim().toLowerCase()), ["argentina", "brazil", "chile", "colombia", "ecuador", "paraguay", "peru", "uruguay"]);
      // No column (or link) overlaps the next.
      const [argentina, brazil] = await Promise.all(["#menu-ar", "#menu-br"].map((id) => menu.locator(id).boundingBox()));
      const widest = await menu.locator("#menu-ar a").evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().right)));
      assert.ok(widest <= brazil.x && argentina.x + argentina.width <= brazil.x, `columns overlap: ${widest} > ${brazil.x}`);
      assert.equal(await menu.locator("#menu-conmebol").count(), 0);
      await openContinent(menu, "North America");
      assert.deepEqual((await menu.locator("#menu-us a").allInnerTexts()).map((x) => x.trim()), ["MLS"]);
      assert.deepEqual((await menu.locator("#menu-mx a").allInnerTexts()).map((x) => x.trim()), ["Liga MX"]);
      await openContinent(menu, "Asia");
      assert.deepEqual((await menu.locator("#menu-sa a").allInnerTexts()).map((x) => x.trim()), ["Saudi Pro League"]);
      assert.deepEqual((await menu.locator("#menu-jp a").allInnerTexts()).map((x) => x.trim()), ["J1 League"]);
      // Cups: the continental competitions, then every domestic cup with its country's flag.
      await desktop.keyboard.press("Escape");
      await menu.getByTestId("menu-cups-button").click();
      assert.deepEqual((await menu.locator("#cups-eu a").allInnerTexts()).map((x) => x.trim()), ["Champions League", "Europa League", "Conference League"]);
      assert.deepEqual((await menu.locator("#cups-conmebol a").allInnerTexts()).map((x) => x.trim()), ["Copa Libertadores", "Copa Sudamericana"]);
      // FIFA's (#265): the Intercontinental Cup, in a column of its own.
      assert.deepEqual((await menu.locator("#cups-fifa a").allInnerTexts()).map((x) => x.trim()), ["FIFA Intercontinental Cup"]);
      assert.equal(await menu.locator("#cups-domestic a").count(), 8);
      await desktop.close();

      const pt = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await pt.goto(`${BASE_URL}/pt`);
      const ptMenu = pt.locator('[data-testid="league-menu"]');
      await ptMenu.getByTestId("menu-leagues-button").click();
      assert.deepEqual((await ptMenu.getByTestId("menu-continent").allInnerTexts()).map((x) => x.trim()), ["Europa", "América do Sul", "América do Norte", "Ásia"]);
      await openContinent(ptMenu, "Europa");
      const ptColumns = (await ptMenu.locator('[data-testid="menu-panel"] p').allInnerTexts()).map((x) => x.trim().toLowerCase());
      assert.deepEqual(ptColumns.slice(0, 2), ["alemanha", "áustria"]);
      await pt.close();

      const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
      await phone.goto(`${BASE_URL}/en`);
      assert.equal(await phone.locator('[data-testid="league-menu"]').isVisible(), false, "continent bar hidden on phones");
      const burger = phone.locator('[data-testid="mobile-menu-button"]');
      await burger.tap();
      const mobile = phone.locator('[data-testid="mobile-menu"]');
      await mobile.waitFor();
      // One row per continent, all closed on the home page: no competition links yet.
      const rows = mobile.locator('[data-testid="mobile-continent-button"]');
      // Europe's row: UEFA and the big five's flags, whatever the menu's order.
      assert.deepEqual(await rows.nth(0).locator("[data-flag]").evaluateAll((els) => els.map((e) => e.dataset.flag)), ["eu", "gb-eng", "es", "de", "it", "fr"]);
      assert.deepEqual(await rows.evaluateAll((els) => els.map((e) => e.firstElementChild.textContent.trim())), ["Europe", "South America", "North America", "Asia", "World"]);
      // All five game modes are accessible from the menu before a continent opens.
      assert.deepEqual(await mobile.locator("a").evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
        modeLinks, "continents start closed");
      const countriesShown = async () => (await mobile.locator("li > div > p").allInnerTexts()).map((x) => x.trim().toLowerCase());
      // Asia: only its countries.
      await rows.nth(3).tap();
      assert.deepEqual(await countriesShown(), ["japan", "saudi arabia"]);
      assert.equal(await rows.nth(3).getAttribute("aria-expanded"), "true");
      // South America closes Asia.
      await rows.nth(1).tap();
      assert.deepEqual(await countriesShown(), ["conmebol", "argentina", "brazil", "chile", "colombia", "ecuador", "paraguay", "peru", "uruguay"]);
      assert.equal(await rows.nth(3).getAttribute("aria-expanded"), "false");
      await rows.nth(0).tap();
      assert.deepEqual(await countriesShown(), ["uefa", "austria", "belgium", "england", "france", "germany", "greece", "italy", "netherlands", "portugal", "scotland", "spain", "turkey"]);
      await phone.keyboard.press("Escape");
      await mobile.waitFor({ state: "detached" });
      await burger.tap();
      await rows.nth(1).tap();
      await mobile.getByRole("link", { name: "Brasileirão Série B" }).tap();
      await phone.waitForURL(/\/en\/brasileirao-serie-b$/);
      await mobile.waitFor({ state: "detached" });
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390, "no horizontal page scroll");
      // On a competition's page, its continent starts open.
      await phone.goto(`${BASE_URL}/en/saudi-pro-league`);
      await burger.tap();
      await mobile.waitFor();
      assert.deepEqual(await countriesShown(), ["japan", "saudi arabia"]);
      await phone.context().close();
    });

    await step("kick-off times follow the visitor's time zone", async () => {
      const shown = {};
      for (const timezoneId of ["America/Sao_Paulo", "Europe/Lisbon"]) {
        const ctx = await browser.newContext({ timezoneId, locale: "en-US" });
        const p = await ctx.newPage();
        await p.goto(LEAGUE);
        const kickoff = p.locator('[data-testid="kickoff"]').first();
        await kickoff.waitFor();
        const utc = await kickoff.getAttribute("data-utc");
        const text = await kickoff.innerText();
        const hour = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", timeZone: timezoneId }).format(new Date(utc));
        assert.ok(text.includes(hour), `${timezoneId}: expected ${hour} in "${text}"`);
        shown[timezoneId] = text;
        await ctx.close();
      }
      assert.notEqual(shown["America/Sao_Paulo"], shown["Europe/Lisbon"]);
    });

    await step("layout: the sticky command bar and the fixtures beside the table on a desktop, separate Matches tab and fixed actions on phones", async () => {
      // Desktop (1280×900): the views stay in view while scrolling, a view is one click away, the fixtures card sits
      // beside the table. The actions are each one visible button.
      const desktop = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await desktop.goto(`${BASE_URL}/en/premier-league`);
      await desktop.waitForLoadState("networkidle");
      const rail = desktop.getByTestId("fixtures");
      assert.equal(await rail.evaluate((e) => getComputedStyle(e).position), "sticky");
      const [railBox, tableBox] = [await rail.boundingBox(), await desktop.getByTestId("standings-card").boundingBox()];
      assert.ok(Math.abs(railBox.y - tableBox.y) <= 8, `the rail starts with the table's card (${railBox.y} / ${tableBox.y})`);
      assert.ok(railBox.x > tableBox.x + tableBox.width, "the fixtures beside the table");
      for (const name of ["Undo", "Reset", "Simulate rest of season"]) {
        const buttons = desktop.getByRole("button", { name, exact: true });
        assert.equal(await buttons.count(), 1, `one ${name} button`);
        assert.ok(await buttons.isVisible(), `${name} visible`);
      }
      // 2,000px down, or less where the simulator ends sooner (the sample's short season): still inside it.
      await desktop.evaluate(() => {
        const sim = document.querySelector(".sim").getBoundingClientRect();
        window.scrollTo(0, Math.min(2000, sim.bottom + window.scrollY - 400));
      });
      await desktop.waitForTimeout(100);
      const tabsTop = (await desktop.getByRole("tablist", { name: "Simulator views" }).boundingBox()).y;
      // The banner yields the vertical space to the table as the controls stick.
      const heading = await desktop.getByTestId("league-heading").boundingBox();
      assert.ok(tabsTop >= 64 && heading.y + heading.height < 0, "the title scrolls away");
      const barTop = await desktop.locator(".lp-bar").evaluate((e) => e.getBoundingClientRect().top);
      assert.ok(barTop >= 0 && barTop <= 80, `the command bar stays stuck (${barTop})`);
      await desktop.getByRole("tab", { name: "Projected" }).click();
      assert.match(desktop.url(), /#projected$/);
      const projectedBox = await desktop.getByTestId("projected-table").boundingBox();
      assert.ok(projectedBox.y >= 0 && projectedBox.y < 900, `the projected table in view (${projectedBox.y})`);
      await desktop.close();

      // Phones (390, 360, 320; EN, PT, ES): no sideways scroll; the views as pills; the actions fixed above the tab bar.
      for (const [width, lang] of [[390, "en"], [390, "pt"], [390, "es"], [360, "en"], [320, "en"], [320, "pt"]]) {
        const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
        const phone = await ctx.newPage();
        await phone.goto(`${BASE_URL}/${lang}/premier-league`);
        await phone.waitForLoadState("networkidle");
        assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), width, `${lang} ${width}px: no sideways scroll`);
        assert.ok(await phone.locator('[role="tablist"] [role="tab"]').first().isVisible(), `${lang} ${width}px: pills`);
        const actions = phone.getByTestId("actions");
        assert.equal(await actions.evaluate((e) => getComputedStyle(e).position), "fixed");
        const [bar, tabBar] = [await actions.boundingBox(), await phone.getByTestId("tab-bar").boundingBox()];
        assert.ok(bar.y + bar.height <= tabBar.y + 1, `${lang} ${width}px: the action bar sits on the tab bar (${bar.y + bar.height} / ${tabBar.y})`);
        for (const h of await actions.locator("button").evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().height))) {
          assert.ok(h >= 44, `${lang} ${width}px: a ${h}px button`);
        }
        await ctx.close();
      }
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const phone = await ctx.newPage();
      await phone.goto(`${BASE_URL}/en/premier-league`);
      await phone.waitForLoadState("networkidle");
      const before = await totalPoints(phone);
      await phone.getByRole("tab", { name: "Matches" }).click();
      assert.ok(await phone.getByTestId("fixtures").isVisible());
      assert.ok(await phone.getByTestId("standings").isHidden());
      const game = phone.locator('[data-testid="match-row"]').filter({ has: phone.locator("input:not([disabled])") }).first();
      await game.locator("input").nth(0).fill("3");
      await game.locator("input").nth(1).fill("1");
      await phone.getByRole("tab", { name: "Table", exact: true }).click();
      assert.ok(await phone.getByTestId("standings").isVisible());
      assert.equal(await totalPoints(phone), before + 3, "a typed score counts");
      // Past the simulator (the footer: the facts are in the Info & FAQ tab since issue #257): the action bar is out of the way.
      await phone.locator("footer").last().scrollIntoViewIfNeeded();
      await phone.waitForFunction(() => getComputedStyle(document.querySelector('[data-testid="actions"]')).visibility === "hidden");
      assert.equal(await phone.getByTestId("actions").isVisible(), false, "no action bar over the facts");
      // A view's own address opens it.
      await phone.goto(`${BASE_URL}/en/premier-league#projected`);
      await phone.waitForFunction(() => document.querySelector('[data-view]')?.getAttribute("data-view") === "projected");
      assert.equal(await phone.getByRole("tab", { name: "Projected" }).getAttribute("aria-selected"), "true");
      assert.ok(await phone.getByTestId("projected-table").isVisible());
      await ctx.close();
    });

    await step("league page server HTML: one H1, every view's text (the projected table, round by round, the table, the FAQ) without JavaScript", async () => {
      for (const [lang, title, rounds, faq] of [
        ["en", "Projected final table", "Round by round", "Frequently asked questions"],
        ["pt", "Classificação final projetada", "Rodada a rodada", "Perguntas frequentes"],
      ]) {
        const html = await (await page.request.get(`${BASE_URL}/${lang}/premier-league`)).text();
        assert.equal(html.match(/<h1[\s>]/g)?.length, 1, `${lang}: one H1`);
        assert.ok(html.includes(title), `${lang}: the projected table's heading`);
        assert.equal(html.match(/data-testid="projected-row"/g)?.length, 20, `${lang}: 20 projected rows`);
        assert.ok(html.includes('data-testid="projected-history"') && html.includes(rounds), `${lang}: round by round`);
        assert.ok(html.includes('data-testid="standings"'), `${lang}: the table`);
        assert.ok(html.includes(faq), `${lang}: the FAQ`);
        assert.ok(html.includes('role="tablist"'), `${lang}: the views`);
        // The round-by-round grid itself is drawn in the browser (src/components/ProjectedTable.tsx): only numbers, a
        // column more every round; its heading and note above are in the HTML.
        assert.ok(!html.includes('data-testid="projected-grid"'), `${lang}: no grid in the server HTML`);
      }
    });

    await step("Portuguese and Spanish pages are translated", async () => {
      await page.goto(`${BASE_URL}/pt/brasileirao`);
      await page.getByRole("button", { name: "Simular rodada" }).waitFor();
      await page.goto(`${BASE_URL}/es/la-liga`);
      await page.getByRole("button", { name: "Simular jornada" }).waitFor();
    });

    await step("table shows no +N points badge after simulating", async () => {
      await page.goto(LEAGUE);
      await page.getByRole("button", { name: "Simulate matchday" }).click();
      const cells = await page.locator('[data-testid="standings-row"] [data-testid="points"]').allInnerTexts();
      assert.ok(cells.every((c) => /^-?\d+$/.test(c.trim())), cells.join(","));
      assert.equal(await page.locator(".desk-delta").count(), 0);
      await page.getByRole("button", { name: "Undo" }).click();
    });

    await step("About, Privacy and Contact pages in every language, linked from the footer", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const titles = {
        en: ["About FootSimu", "Privacy policy", "Contact"],
        pt: ["Sobre o FootSimu", "Política de privacidade", "Contato"],
        es: ["Acerca de FootSimu", "Política de privacidad", "Contacto"],
      };
      for (const [locale, [about, privacy, contact]] of Object.entries(titles)) {
        for (const [page, heading] of [["about", about], ["privacy", privacy], ["contact", contact]]) {
          const response = await p.goto(`${BASE_URL}/${locale}/${page}`);
          assert.equal(response.status(), 200, `${locale}/${page}`);
          assert.equal((await p.locator("h1").innerText()).trim(), heading);
          assert.match(await p.title(), new RegExp(heading));
          const hreflang = await p.locator('link[rel="alternate"][hreflang]').evaluateAll((l) => l.map((x) => x.getAttribute("href")));
          assert.ok(hreflang.some((h) => h.endsWith(`/pt/${page}`)) && hreflang.some((h) => h.endsWith(`/es/${page}`)), `${locale}/${page} hreflang`);
        }
        assert.equal(await p.locator('a[href="mailto:contact@footsimu.com"]').count(), 1, `${locale} contact email`);
      }
      // Privacy: dated, and it says how predictions, analytics and ads are handled.
      await p.goto(`${BASE_URL}/en/privacy`);
      const privacy = await p.locator('[data-testid="legal-page"]').innerText();
      for (const words of [/Last updated/, /local storage/, /Vercel Web Analytics/, /Google AdSense/, /consent/]) assert.match(privacy, words);
      // The footer reaches them, in the page's language.
      await p.goto(`${BASE_URL}/pt/premier-league`);
      const links = p.locator('[data-testid="site-links"] a');
      assert.deepEqual(await links.allInnerTexts(), ["Sobre", "Privacidade", "Contato"]);
      await links.nth(1).click();
      await p.waitForURL(/\/pt\/privacy$/);
      // About links to Contact inside the site.
      await p.goto(`${BASE_URL}/en/about`);
      await p.getByRole("link", { name: "let us know" }).click();
      await p.waitForURL(/\/en\/contact$/);
      // No ads until a publisher id is set: no AdSense code, ads.txt is a 404.
      assert.equal(await p.locator('script[src*="adsbygoogle"]').count(), 0);
      assert.equal(await p.locator('meta[name="google-adsense-account"]').count(), 0);
      if (!process.env.EXPECT_ADSENSE) assert.equal((await p.request.get(`${BASE_URL}/ads.txt`)).status(), 404);
      const sitemap = await fullSitemap(BASE_URL);
      for (const page of ["about", "privacy", "contact"]) assert.match(sitemap, new RegExp(`footsimu\\.com/es/${page}<`));
      await p.close();
    });

    await step("domestic chances carry a note on early-season estimates; continental ones don't", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      for (const [path, text] of [
        ["en/premier-league", /Early in the season these chances are rough estimates, based on current form and last season's results\./],
        ["pt/brasileirao", /No começo da temporada, essas chances são estimativas aproximadas/],
        ["es/la-liga", /Al principio de la temporada, estas probabilidades son estimaciones aproximadas/],
      ]) {
        await p.goto(`${BASE_URL}/${path}`);
        await p.getByRole("tab", { name: /Chances|Probabilidades/ }).click();
        await p.locator('[data-testid="chances-note"]').waitFor({ timeout: 90000 });
        assert.match(await p.locator('[data-testid="chances-note"]').innerText(), text);
      }
      await p.goto(`${BASE_URL}/en/champions-league`);
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="chances"] tbody tr').first().waitFor({ timeout: 90000 });
      assert.equal(await p.locator('[data-testid="chances-note"]').count(), 0);
      await p.close();
    });

    await step("league pages explain their format and places", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/premier-league#info`);
      const facts = p.locator('[data-testid="league-facts"]');
      await facts.waitFor({ state: "visible" });
      assert.match(await facts.locator("h2").innerText(), /Premier League format/);
      assert.match(await facts.innerText(), /20 clubs take part\. Each club plays every other club twice, home and away: 38 games\./);
      assert.deepEqual((await facts.locator('[data-testid="league-places"] li').allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim()), [
        "1st–4th Champions League",
        "5th Europa League",
        "6th Conference League",
        "18th–20th Relegation",
      ]);
      await p.goto(`${BASE_URL}/en/greek-super-league`);
      assert.match(await facts.innerText(), /After 26 rounds the table splits into separate tables: 1st–4th: Championship play-offs, 5th–8th: Europe play-offs, 9th–14th: Relegation play-outs\..*half of them, rounded up/s);
      await p.goto(`${BASE_URL}/pt/liga-mx`);
      assert.match(await facts.innerText(), /Em cada torneio, cada clube enfrenta todos os outros uma vez: 17 jogos\./);
      await p.goto(`${BASE_URL}/es/scottish-premiership`);
      assert.match(await facts.innerText(), /3 veces: 33 partidos/);
      // Continental competitions keep their own explanation.
      await p.goto(`${BASE_URL}/en/champions-league`);
      assert.equal(await facts.count(), 0);
      await p.close();
    });

    await step("Past Winners: the Premier League's third tab opens its history page (every champion since 1888 in eras, most titles, era chips, a club search, EN/PT/ES, a phone); back to the table keeps the prediction; no tab or page for a league without a history", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/premier-league`);
      await p.waitForLoadState("networkidle");
      // A prediction first: it must survive the trip to the history and back.
      const before = await totalPoints(p);
      await p.getByRole("button", { name: "Simulate matchday" }).click();
      let after = before;
      for (let i = 0; i < 50 && after === before; i++) {
        await p.waitForTimeout(100);
        after = await totalPoints(p);
      }
      assert.notEqual(after, before, "a matchday simulated");
      // The Past Winners tab is in the page (issue #257): the whole history (the ten latest seasons in the server HTML, the
      // rest drawn in the browser) and the most titles, the prediction kept.
      const tab = p.getByTestId("past-winners-tab");
      await tab.click();
      await p.waitForURL(/\/en\/premier-league#winners$/);
      const recent = p.getByTestId("league-past-winners");
      await recent.waitFor({ state: "visible" });
      await p.waitForFunction(() => document.querySelectorAll('[data-testid="league-past-winners"] [data-testid="past-winners-row"]').length === 138);
      assert.match(await recent.getByTestId("past-winners-row").first().innerText(), /2025-26[\s\S]*Arsenal/);
      assert.equal(await recent.getByTestId("past-winners-title").count(), 5);
      assert.equal(await totalPoints(p), after, "the prediction stays");
      // Its link opens the full list, the canonical page.
      const all = recent.getByTestId("past-winners-all");
      assert.equal(await all.getAttribute("href"), "/en/premier-league/past-winners");
      await all.click();
      await p.waitForURL(/\/en\/premier-league\/past-winners$/);
      await p.getByTestId("past-winners").waitFor();
      // The simulator is put away: no table, fixtures or buttons; its own title and metadata.
      for (const id of ["standings", "fixtures", "actions"]) assert.equal(await p.getByTestId(id).count(), 0, id);
      assert.equal(await p.locator("h1").count(), 1);
      assert.equal((await p.locator("h1").innerText()).trim(), "Premier League past winners");
      assert.equal(await p.title(), "Premier League past winners: every champion since 1888 | FootSimu");
      assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), "https://footsimu.com/en/premier-league/past-winners");
      assert.equal(await p.locator('link[rel="alternate"][hreflang="x-default"]').getAttribute("href"), "https://footsimu.com/en/premier-league/past-winners");
      assert.equal(await p.locator('link[rel="alternate"][hreflang="pt"]').getAttribute("href"), "https://footsimu.com/pt/premier-league/past-winners");
      // Every season, newest first, in its era; the war years as muted rows.
      const rows = p.getByTestId("past-winners-row");
      assert.equal(await rows.count(), 138);
      assert.match(await rows.first().innerText(), /2025-26[\s\S]*Arsenal[\s\S]*85 pts[\s\S]*Manchester City[\s\S]*78 pts[\s\S]*Manchester United[\s\S]*71 pts/);
      assert.deepEqual(await p.getByTestId("past-winners-era").allInnerTexts(), ["Premier League (1992–)", "Football League First Division (1892–1992)", "Football League (1888–1892)"]);
      assert.equal(await p.locator('[data-testid="past-winners-row"][data-status="not_held"]').count(), 10);
      assert.match(await p.locator('[data-testid="past-winners-row"][data-status="not_held"]').first().innerText(), /1945-46[\s\S]*Not held: League suspended due to the Second World War/);
      assert.match(await p.locator('[data-testid="past-winners-row"][data-status="abandoned"]').innerText(), /1939-40[\s\S]*Abandoned: Season abandoned/);
      // The name used that season, with the club it is today: The Wednesday's three titles.
      assert.equal(await p.locator('[data-place="champion"] span[title="now Sheffield Wednesday"]').count(), 3);
      // Most titles, from the data.
      const titles = p.getByTestId("past-winners-title");
      assert.deepEqual(await titles.evaluateAll((els) => els.map((e) => e.dataset.titles)), ["20", "20", "14", "10", "9"]);
      const names = await titles.allInnerTexts();
      for (const [i, n] of ["Liverpool", "Manchester United", "Arsenal", "Manchester City", "Everton"].entries()) assert.ok(names[i].includes(n), `${i + 1}: ${n}`);
      // Five cards on one row.
      const cardTops = await Promise.all([0, 1, 2, 3, 4].map(async (i) => (await titles.nth(i).boundingBox()).y));
      assert.ok(cardTops.every((y) => Math.abs(y - cardTops[0]) < 2), `the five cards side by side: ${cardTops.join(", ")}`);
      // Era chips and the club search, in place.
      const chips = p.getByTestId("past-winners-chip");
      assert.deepEqual(await chips.allInnerTexts(), ["All", "Premier League (1992–)", "Football League First Division (1892–1992)", "Football League (1888–1892)"]);
      await chips.nth(1).click();
      assert.equal(await rows.count(), 34);
      assert.equal(await p.getByTestId("past-winners-era").count(), 1);
      await chips.nth(0).click();
      assert.equal(await rows.count(), 138);
      const search = p.getByTestId("past-winners-search");
      await search.fill("Leicester");
      assert.equal(await rows.count(), 3, "champions 2015-16, runners-up 1928-29, third 1927-28");
      for (const text of await rows.allInnerTexts()) assert.match(text, /Leicester City/);
      await search.fill("nobody");
      await p.getByTestId("past-winners-empty").waitFor();
      await search.fill("");
      assert.equal(await rows.count(), 138);
      assert.equal(await p.url(), `${BASE_URL}/en/premier-league/past-winners`, "filters don't touch the URL");
      // Back to the table: the prediction as it was.
      await p.getByTestId("view-table").click();
      await p.waitForURL(/\/en\/premier-league$/);
      await p.locator('[data-testid="standings"]').waitFor();
      await p.waitForLoadState("networkidle");
      assert.equal(await totalPoints(p), after, "the prediction survives the trip");
      // Chances, from the history page.
      await p.goto(`${BASE_URL}/en/premier-league/past-winners`);
      await p.getByTestId("view-chances").click();
      await p.waitForURL(/\/en\/premier-league#chances$/);
      await p.locator('[data-testid="chances"]').waitFor({ timeout: 20_000 });
      // A league without a history file: no tab, no page.
      await p.goto(`${BASE_URL}/en/primeira-liga`);
      await p.locator('[role="tablist"]').first().waitFor();
      assert.equal(await p.getByTestId("past-winners-tab").count(), 0);
      assert.equal((await p.request.get(`${BASE_URL}/en/primeira-liga/past-winners`)).status(), 404);
      // The sitemap lists the page in every language.
      const sitemap = await fullSitemap(BASE_URL);
      for (const locale of ["en", "pt", "es"]) assert.match(sitemap, new RegExp(`footsimu\\.com/${locale}/premier-league/past-winners<`));
      // PT and ES.
      await p.goto(`${BASE_URL}/pt/premier-league/past-winners`);
      assert.equal((await p.locator("h1").innerText()).trim(), "Campeões anteriores da Premier League");
      // A title that fits a search result (issue #182).
      assert.equal(await p.title(), "Campeões da Premier League desde 1888 | FootSimu");
      // (innerText keeps the labels' CSS upper case.)
      assert.match(await p.getByTestId("past-winners").innerText(), /Mais títulos[\s\S]*Campeão[\s\S]*Vice[\s\S]*Terceiro[\s\S]*Não disputado/i);
      await p.goto(`${BASE_URL}/es/premier-league/past-winners`);
      assert.equal((await p.locator("h1").innerText()).trim(), "Campeones anteriores de la Premier League");
      assert.match(await p.getByTestId("past-winners").innerText(), /Más títulos[\s\S]*Campeón[\s\S]*Subcampeón[\s\S]*Tercero[\s\S]*No disputado/i);
      await p.close();
      // A phone: a card a season with the placings stacked, tap-sized, no sideways scroll.
      const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await phone.goto(`${BASE_URL}/en/premier-league/past-winners`);
      await phone.getByTestId("past-winners").waitFor();
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390, "no horizontal scroll");
      assert.ok((await phone.getByTestId("past-winners-chip").first().boundingBox()).height >= 44, "tap-sized chips");
      // The top three as cards on one row (the fourth and fifth only from tablets up).
      const phoneCards = phone.locator('[data-testid="past-winners-title"]:visible');
      assert.equal(await phoneCards.count(), 3, "three cards on a phone");
      const phoneTops = await Promise.all([0, 1, 2].map(async (i) => (await phoneCards.nth(i).boundingBox()).y));
      assert.ok(phoneTops.every((y) => Math.abs(y - phoneTops[0]) < 2), `the three cards side by side: ${phoneTops.join(", ")}`);
      assert.match(await phoneCards.first().innerText(), /1[\s\S]*Liverpool[\s\S]*20[\s\S]*titles/i);
      assert.ok((await phone.getByTestId("past-winners-search").boundingBox()).height >= 44, "a tap-sized search box");
      const first = phone.getByTestId("past-winners-row").first();
      const boxes = await Promise.all([0, 1, 2].map((i) => first.locator("[data-place]").nth(i).boundingBox()));
      assert.ok(boxes[0].y < boxes[1].y && boxes[1].y < boxes[2].y, "the placings stacked");
      assert.ok(boxes.every((b) => b.height >= 44), "tap-sized placings");
      assert.match(await first.locator('[data-place="champion"]').innerText(), /Champion[\s\S]*Arsenal/i);
      await phone.close();
    });

    await step("Past Winners: Serie A's history (1898 on), with 1921-22's two championships, the two titles revoked and the places shared", async () => {
      const p = await browser.newPage();
      await p.goto(`${BASE_URL}/en/serie-a/past-winners`);
      await p.getByTestId("past-winners").waitFor();
      assert.equal((await p.locator("h1").innerText()).trim(), "Serie A past winners");
      assert.equal(await p.getByText(/third place of Serie A since the 1898 season/).count(), 1, "\"of Serie A\", no article in English");
      const rows = p.getByTestId("past-winners-row");
      assert.equal(await rows.count(), 130);
      assert.deepEqual(await p.getByTestId("past-winners-chip").allInnerTexts(), [
        "All",
        "Serie A (1929–)",
        "Divisione Nazionale (1926–1929)",
        "Prima Divisione (1921–1926)",
        "Prima Categoria (1904–1922)",
        "Campionato Italiano di Football (1898–1903)",
      ]);
      const titles = p.getByTestId("past-winners-title");
      assert.deepEqual(await titles.evaluateAll((els) => els.map((e) => e.dataset.titles)), ["36", "21", "19", "9", "7"]);
      // 2004-05: no champion, Juventus struck through as the title revoked.
      const revoked = rows.filter({ hasText: "2004-05" });
      assert.equal(await revoked.locator('[data-place="champion"][data-revoked="true"]').count(), 1);
      assert.match(await revoked.locator('[data-place="champion"]').innerText(), /Juventus[\s\S]*Title revoked/i);
      assert.equal(await p.locator('[data-revoked="true"]').count(), 2, "2004-05 and 1926-27");
      // 1947-48: Milan, Juventus and Triestina second on 49 points, no third.
      const shared = rows.filter({ hasText: "1947-48" });
      assert.equal(await shared.locator('[data-place="runnerUp"]').getAttribute("data-tied"), "3");
      assert.match(await shared.locator('[data-place="runnerUp"]').innerText(), /Milan[\s\S]*Juventus[\s\S]*Triestina[\s\S]*Shared place/i);
      // 1921-22: the CCI's and the FIGC's champions, in their eras.
      assert.deepEqual(await rows.filter({ hasText: "1921-22" }).locator('[data-place="champion"]').allInnerTexts(), ["Pro Vercelli", "Novese"]);
      await p.getByTestId("past-winners-search").fill("Triestina");
      assert.ok((await rows.count()) >= 1);
      await p.goto(`${BASE_URL}/es/serie-a/past-winners`);
      assert.equal((await p.locator("h1").innerText()).trim(), "Campeones anteriores de la Serie A");
      assert.match(await p.getByTestId("past-winners").innerText(), /Título revocado[\s\S]*Puesto compartido/i);
      await p.close();
      const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await phone.goto(`${BASE_URL}/en/serie-a/past-winners`);
      await phone.getByTestId("past-winners").waitFor();
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390, "no horizontal scroll");
      await phone.close();
    });

    await step("Past Winners: the Brasileirão's history (1937 on), with the Taça Brasil and the Robertão both in 1967 and 1968, in PT and ES", async () => {
      const p = await browser.newPage();
      await p.goto(`${BASE_URL}/pt/brasileirao/past-winners`);
      await p.getByTestId("past-winners").waitFor();
      assert.equal((await p.locator("h1").innerText()).trim(), "Campeões anteriores do Brasileirão Série A");
      const rows = p.getByTestId("past-winners-row");
      assert.equal(await rows.count(), 71);
      const chips = await p.getByTestId("past-winners-chip").allInnerTexts();
      for (const chip of ["Taça Brasil (1959–1968)", "Torneio Roberto Gomes Pedrosa (1967–1970)", "Torneio dos Campeões (1937)", "Campeonato Brasileiro Série A (2001–)"]) assert.ok(chips.includes(chip), chip);
      assert.deepEqual(await p.getByTestId("past-winners-title").evaluateAll((els) => els.map((e) => e.dataset.titles)), ["12", "9", "8", "7", "6"]);
      // 1987: Sport (the CBF's) and Flamengo (the Copa União's), no third place; Guarani with its own badge.
      const y1987 = rows.filter({ hasText: /^1987/ });
      assert.equal(await y1987.count(), 2);
      assert.match(await y1987.nth(0).innerText(), /CBF[\s\S]*Sport Recife[\s\S]*Guarani/);
      assert.match(await y1987.nth(1).innerText(), /Copa União[\s\S]*Flamengo[\s\S]*Internacional/);
      assert.equal(await y1987.nth(0).locator('[data-place="runnerUp"] img[src="/badges/v1/64/3448.webp"]').count(), 1, "Guarani's crest");
      assert.equal(await y1987.locator('[data-place="third"] [data-testid="shield-badge"]').count(), 0);
      // 1967: both championships, one after the other, under one heading.
      const both = rows.filter({ hasText: /^1967/ });
      assert.equal(await both.count(), 2);
      assert.match(await both.nth(0).innerText(), /Torneio Roberto Gomes Pedrosa/);
      assert.match(await both.nth(1).innerText(), /Taça Brasil/);
      const eras = await p.getByTestId("past-winners-era").allInnerTexts();
      // 1967 and 1968 under one heading naming both championships' eras.
      assert.ok(eras.includes("Torneio Roberto Gomes Pedrosa (1967–1970) · Taça Brasil (1959–1968)"), eras.join(" / "));
      await p.goto(`${BASE_URL}/es/brasileirao/past-winners`);
      assert.equal((await p.locator("h1").innerText()).trim(), "Campeones anteriores del Brasileirão Série A");
      await p.close();
    });

    await step("Past Winners: Ligue 1's history (1932-33 on), the war years in their place and 1992-93's title withdrawn", async () => {
      const p = await browser.newPage();
      await p.goto(`${BASE_URL}/en/ligue-1/past-winners`);
      await p.getByTestId("past-winners").waitFor();
      assert.equal((await p.locator("h1").innerText()).trim(), "Ligue 1 past winners");
      const rows = p.getByTestId("past-winners-row");
      assert.equal(await rows.count(), 94);
      assert.deepEqual(await p.getByTestId("past-winners-era").allInnerTexts(), ["French championship (1932–)"], "one era, the war years in it");
      assert.equal(await p.locator('[data-testid="past-winners-row"][data-status="not_held"]').count(), 6);
      assert.match(await rows.filter({ hasText: "1992-93" }).locator('[data-place="champion"]').innerText(), /Marseille[\s\S]*Title revoked/i);
      assert.deepEqual(await p.getByTestId("past-winners-title").evaluateAll((els) => els.map((e) => e.dataset.titles)), ["14", "10", "9", "8", "8"]);
      await p.close();
    });

    await step("Past Winners: the Segunda División's history (1929 on), with its North and South groups named in each language", async () => {
      const p = await browser.newPage();
      await p.goto(`${BASE_URL}/es/segunda-division/past-winners`);
      await p.getByTestId("past-winners").waitFor();
      assert.equal((await p.locator("h1").innerText()).trim(), "Campeones anteriores de la Segunda División");
      const rows = p.getByTestId("past-winners-row");
      assert.equal(await rows.count(), 117);
      const groups = rows.filter({ hasText: /^1949-50/ });
      assert.equal(await groups.count(), 2);
      assert.match(await groups.nth(0).innerText(), /Norte[\s\S]*Racing Santander/);
      assert.match(await groups.nth(1).innerText(), /Sur[\s\S]*Alcoyano/);
      await p.goto(`${BASE_URL}/en/segunda-division/past-winners`);
      assert.match(await p.getByTestId("past-winners-row").filter({ hasText: /^1949-50/ }).first().innerText(), /North/);
      await p.close();
    });

    await step("Past Winners: the 2. Bundesliga's history (1974-75 on), with its Nord and Süd seasons under headings naming both", async () => {
      const p = await browser.newPage();
      await p.goto(`${BASE_URL}/en/2-bundesliga/past-winners`);
      await p.getByTestId("past-winners").waitFor();
      const rows = p.getByTestId("past-winners-row");
      assert.equal(await rows.count(), 60);
      const eras = await p.getByTestId("past-winners-era").allInnerTexts();
      assert.deepEqual(eras, [
        "2. Bundesliga (1992–)",
        "2. Bundesliga Nord (1991–1992) · 2. Bundesliga Süd (1991–1992)",
        "2. Bundesliga (1981–1991)",
        "2. Bundesliga Nord (1974–1981) · 2. Bundesliga Süd (1974–1981)",
      ]);
      const split = rows.filter({ hasText: /^1974-75/ });
      assert.equal(await split.count(), 2);
      assert.match(await split.nth(0).innerText(), /North/);
      assert.match(await split.nth(1).innerText(), /South/);
      await p.goto(`${BASE_URL}/pt/2-bundesliga/past-winners`);
      assert.match(await p.getByTestId("past-winners-row").filter({ hasText: /^1974-75/ }).first().innerText(), /Norte/);
      await p.close();
    });

    await step("Past Winners: the Brasileirão Série B's history (1971 on), in PT", async () => {
      const p = await browser.newPage();
      await p.goto(`${BASE_URL}/pt/brasileirao-serie-b/past-winners`);
      await p.getByTestId("past-winners").waitFor();
      assert.equal((await p.locator("h1").innerText()).trim(), "Campeões anteriores do Brasileirão Série B");
      assert.equal(await p.getByTestId("past-winners-row").count(), 56);
      assert.equal(await p.locator('[data-testid="past-winners-row"][data-status="not_held"]').count(), 11);
      // 2026 from ESPN's final standings (issue #177), then 2025.
      assert.match(await p.getByTestId("past-winners-row").first().innerText(), /2026[\s\S]*Novorizontino/);
      assert.match(await p.getByTestId("past-winners-row").nth(1).innerText(), /2025[\s\S]*Coritiba/);
      await p.close();
    });

    await step("Past Winners: the Brasileirão Série C's history (1981 on), in ES", async () => {
      const p = await browser.newPage();
      await p.goto(`${BASE_URL}/es/brasileirao-serie-c/past-winners`);
      await p.getByTestId("past-winners").waitFor();
      assert.equal((await p.locator("h1").innerText()).trim(), "Campeones anteriores del Brasileirão Série C");
      assert.equal(await p.getByTestId("past-winners-row").count(), 46);
      assert.equal(await p.locator('[data-testid="past-winners-row"][data-status="not_held"]').count(), 10);
      // 2026 from the final in the site's CBF results (issue #177), then 2025.
      assert.match(await p.getByTestId("past-winners-row").first().innerText(), /2026[\s\S]*Maringá[\s\S]*Ferroviária/);
      assert.match(await p.getByTestId("past-winners-row").nth(1).innerText(), /2025[\s\S]*Ponte Preta/);
      await p.close();
    });

    await step("SEO: titles, structured data, sitemap, robots and images", async () => {
      await page.goto(`${BASE_URL}/pt/brasileirao`);
      assert.match(await page.title(), /^Simulador do Brasileirão .* \| FootSimu$/);
      assert.equal(await page.locator("h1").count(), 1);
      assert.equal(await page.locator("html").getAttribute("lang"), "pt");
      const types = (await page.locator('script[type="application/ld+json"]').allInnerTexts())
        .flatMap((text) => JSON.parse(text)["@graph"].map((node) => node["@type"]));
      for (const type of ["WebApplication", "BreadcrumbList", "FAQPage"]) assert.ok(types.includes(type), type);
      assert.equal(await page.locator('link[rel="alternate"][hreflang="x-default"]').count(), 1);
      assert.ok(await page.locator('meta[property="og:image"]').getAttribute("content"));

      await page.goto(`${BASE_URL}/en`);
      assert.match(await page.title(), /^Football Simulator/);
      assert.equal(await page.locator("main svg[viewBox='0 0 30 20']").count() >= 6, true, "home flags");

      const sitemap = await fullSitemap(BASE_URL);
      assert.match(sitemap, /footsimu\.com\/pt\/brasileirao/);
      const robots = await (await page.request.get(`${BASE_URL}/robots.txt`)).text();
      assert.match(robots, /Sitemap: https:\/\/footsimu\.com\/sitemap\.xml/);
      for (const locale of ["en", "pt", "es"]) {
        const res = await page.request.get(`${BASE_URL}/${locale}/opengraph-image`);
        assert.equal(res.status(), 200, locale);
        assert.equal(res.headers()["content-type"], "image/jpeg", locale);
        const { width, height } = await require("sharp")(await res.body()).metadata();
        assert.deepEqual([width, height], [1200, 630], locale);
      }
      for (const path of [
        "/pt/brasileirao/opengraph-image",
        "/es/copa-del-rey/opengraph-image",
        "/en/champions-league/opengraph-image",
        "/apple-icon",
      ]) {
        const res = await page.request.get(`${BASE_URL}${path}`);
        assert.equal(res.status(), 200, path);
        assert.equal(res.headers()["content-type"], "image/png", path);
        if (path !== "/apple-icon") {
          const { width, height } = await require("sharp")(await res.body()).metadata();
          assert.deepEqual([width, height], [1200, 630], path);
        }
      }
    });

    assert.deepEqual(errors, [], `browser errors:\n${errors.join("\n")}`);

    await step("footer lists every competition by name; no 'other simulators' block", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/premier-league`);
      assert.doesNotMatch(await p.locator("main").innerText(), /Other league simulators/);
      const links = (await p.locator("footer nav a").allInnerTexts()).map((x) => x.trim());
      assert.equal(links.length, 50, "every competition once");
      assert.ok(links.every((x) => !/Simulator/.test(x)), links.join(", "));
      assert.ok(links.includes("Premier League") && links.includes("Süper Lig") && links.includes("Champions League"));
      await p.close();
    });

    await step("home page: no long list of every competition, feature cards stay", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en`);
      const text = await p.locator("main").innerText();
      assert.doesNotMatch(text, /A free football simulator for the top leagues/);
      assert.match(text, /Your predictions[\s\S]*Realistic simulation[\s\S]*Season chances/);
      await p.close();
    });

    await step("club pages: linked from the table and fixtures, chances, fixtures, SEO tags, card, sitemap, 404s", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/premier-league`);
      const link = p.locator('[data-testid="standings"] [data-testid="club-link"]').first();
      const href = await link.getAttribute("href");
      assert.match(href, /^\/en\/premier-league\/team\/[a-z0-9-]+$/);
      assert.ok((await p.locator('[data-testid="match-row"] [data-testid="club-link"]').count()) > 0, "fixture names link too");
      await link.click();
      await p.waitForURL(`${BASE_URL}${href}`);
      await p.goto(`${BASE_URL}${href}`);
      // The club name stands alone above the actions and stats.
      assert.equal(await p.locator("h1").count(), 1);
      const h1 = (await p.locator("h1").innerText()).trim();
      assert.equal(await p.locator(".club-profile h1 + *").count(), 0);
      const title = await p.title();
      assert.ok(title.startsWith(`${h1} `) && title.endsWith(": title, Champions League and relegation chances | FootSimu"), title);
      // Keep changing percentages on the graphic and out of the description.
      const description = await p.locator('meta[name="description"]').getAttribute("content");
      assert.doesNotMatch(description, /%/);
      assert.ok(description.includes(h1) && description.includes("Premier League"), description);
      assert.ok(description.length <= 160, description);
      assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), `https://footsimu.com${href}`);
      for (const [lang, path] of [["en", "en"], ["pt", "pt"], ["es", "es"]]) {
        assert.equal(await p.locator(`link[rel="alternate"][hreflang="${lang}"]`).getAttribute("href"), `https://footsimu.com${href.replace(/^\/en/, `/${path}`)}`);
      }
      assert.match(await p.locator('meta[property="og:image"]').getAttribute("content"), /\/team\/[a-z0-9-]+\/opengraph-image/);
      const ld = JSON.parse(await p.locator('script[type="application/ld+json"]').first().textContent());
      assert.equal(ld["@graph"][0]["@type"], "SportsTeam");
      assert.equal(ld["@graph"][0].memberOf.name, "Premier League");
      assert.ok(await p.getByTestId("club-stats").isVisible());
      assert.equal(await p.locator('[data-testid="club-chances"] [data-zone]').count(), 5);
      assert.ok((await p.locator('[data-testid="club-form"] [data-result] svg').count()) > 0, "form badges are Lucide icons");
      const fixtures = await p.getByTestId("club-fixture").count();
      assert.ok(fixtures > 0);
      assert.equal(await p.locator('[data-testid="club-toughest"] li').count(), Math.min(3, fixtures));
      assert.equal(await p.locator('[data-testid="club-others"] li').count(), 19);
      // The season so far (issue #181): its chances after each round, the round that moved its main chance most, its
      // next three games (each to its preview and its opponent's page), and its country's other competitions.
      const trend = p.getByTestId("club-trend");
      assert.equal(await trend.locator("svg polyline").count(), await trend.locator(".trend-legend li").count());
      assert.match(await trend.locator(".trend-legend").innerText(), /Title[\s\S]*\d+%/);
      assert.match(await p.getByTestId("club-swing").innerText(), /^Their biggest swing came after Matchday \d+(: a \d+–\d+ (win|draw|defeat) (at home to|away at) .+|, a round they didn't play in: results elsewhere) (lifted|cut) their .+ from (\d+|<1)% to (\d+|<1)%\.$/);
      const next = p.locator('[data-testid="club-next"] li');
      assert.equal(await next.count(), 3);
      for (const href of await next.locator("a.pv").evaluateAll((a) => a.map((x) => x.getAttribute("href")))) assert.match(href, /^\/en\/premier-league\/match\/[a-z0-9-]+-\d{4}-\d{2}-\d{2}$/);
      for (const href of await next.locator("a:not(.pv)").evaluateAll((a) => a.map((x) => x.getAttribute("href")))) assert.match(href, /^\/en\/premier-league\/team\/[a-z0-9-]+$/);
      const more = await p.locator('[data-testid="club-more"] a').evaluateAll((a) => a.map((x) => x.getAttribute("href")));
      assert.match(await p.locator('[data-testid="club-more"] h2').innerText(), /^More in England$/);
      for (const path of ["/en/premier-league/odds", "/en/fa-cup", "/en/efl-cup", "/en/champions-league"]) assert.ok(more.includes(path), `${path} in ${more.join(", ")}`);
      assert.equal(await p.getByTestId("club-simulate").getAttribute("href"), "/en/premier-league");
      // The card.
      const card = await p.request.get(`${BASE_URL}${href}/opengraph-image`);
      assert.equal(card.status(), 200);
      assert.equal(card.headers()["content-type"], "image/png");
      // In Portuguese and Spanish too.
      await p.goto(`${BASE_URL}${href.replace(/^\/en/, "/pt")}`);
      assert.equal((await p.locator("h1").innerText()).trim(), h1);
      assert.equal(await p.locator(".club-profile h1 + *").count(), 0);
      await p.goto(`${BASE_URL}${href.replace(/^\/en/, "/es")}`);
      assert.equal(await p.locator(".club-profile h1 + *").count(), 0);
      // Conferences (MLS) and annual tables (Argentina) have pages too; continental competitions don't.
      const sitemap = await fullSitemap(BASE_URL);
      // Only the home leagues' club pages are indexable and in the sitemap (src/lib/indexPolicy.ts); the others
      // load, linked from their tables, `noindex, follow`, in every language.
      for (const [slug, indexed] of [["mls", true], ["brasileirao", true], ["argentina-primera-division", false], ["greek-super-league", false]]) {
        const url = (await clubPaths(p.request, slug))[0];
        assert.ok(url, slug);
        for (const locale of ["en", "pt", "es"]) {
          const localized = url.replace(/^\/en/, `/${locale}`);
          const res = await p.goto(`${BASE_URL}${localized}`);
          assert.equal(res.status(), 200, localized);
          assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), `https://footsimu.com${localized}`);
          const robots = (await p.locator('meta[name="robots"]').getAttribute("content")) ?? "";
          if (indexed) assert.doesNotMatch(robots, /noindex/, localized);
          else assert.match(robots, /^noindex,\s*follow$/, localized);
          assert.equal(sitemap.includes(`https://footsimu.com${localized}<`), indexed, `${localized} in the sitemap: ${indexed}`);
        }
        assert.ok((await p.locator('[data-testid="club-chances"] [data-zone]').count()) > 0, url);
      }
      assert.doesNotMatch(sitemap, /champions-league\/team\//);
      assert.equal((await p.goto(`${BASE_URL}/en/premier-league/team/not-a-club`)).status(), 404);
      assert.equal((await p.goto(`${BASE_URL}/en/champions-league/team/arsenal`)).status(), 404);
      await p.close();
      // Phones: nothing wider than the screen.
      const m = await browser.newPage({ viewport: { width: 360, height: 780 } });
      await m.goto(`${BASE_URL}${href}`);
      assert.equal(await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0);
      await m.close();
    });

    await step("MLS club pages: every club's page answers 200 in every language, all requested at once", async () => {
      const sitemap = await fullSitemap(BASE_URL);
      const paths = [...new Set([...sitemap.matchAll(/<loc>https:\/\/footsimu\.com\/en(\/mls\/team\/[a-z0-9-]+)<\/loc>/g)].map((m) => m[1]))];
      assert.equal(paths.length, 30, "every MLS club");
      // A crawl: every club page in every language at the same moment.
      const statuses = await Promise.all(
        paths.flatMap((path) => ["en", "pt", "es"].map(async (locale) => [`/${locale}${path}`, (await page.request.get(`${BASE_URL}/${locale}${path}`)).status()])),
      );
      for (const [path, status] of statuses) assert.equal(status, 200, path);
    });

    await step("club pages: play-off chances (Championship promotion, the MLS Cup) next to the play-off places", async () => {
      const sitemap = await fullSitemap(BASE_URL);
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const firsts = { championship: (await clubPaths(p.request, "championship"))[0], mls: (await clubPaths(p.request, "mls"))[0], "premier-league": (await clubPaths(p.request, "premier-league"))[0] };
      const first = (slug) => firsts[slug];
      await p.goto(`${BASE_URL}${first("championship")}`);
      const elc = p.getByTestId("club-playoff");
      assert.equal(await elc.getAttribute("data-kind"), "promotion");
      assert.match(await elc.innerText(), /Promoted via the play-offs[\s\S]*\d+%[\s\S]*Reaches the final: \d+%[\s\S]*Promoted in all: \d+%/);
      await p.goto(`${BASE_URL}${first("mls")}`);
      const mls = p.getByTestId("club-playoff");
      assert.equal(await mls.getAttribute("data-kind"), "title");
      assert.match(await mls.innerText(), /Wins the MLS Cup[\s\S]*\d+%/);
      // Its 1st–7th: straight into Round One (issue #181: "MLS Cup playoffs 0%" read as no play-off at all for a wild card).
      assert.match(await p.locator('[data-testid="club-chances"] [data-zone="playoffs"]').innerText(), /^Direct to Round One/);
      // …and the same in its chance trend and its biggest swing, when it has them (never "play-offs" for the 1st–7th).
      if (await p.getByTestId("club-trend").count()) {
        const legend = await p.locator("#club-trend-legend li").allInnerTexts();
        assert.ok(legend.some((x) => /^Direct to Round One/.test(x)), legend.join(" | "));
        assert.ok(!legend.some((x) => /play-?off/i.test(x)), legend.join(" | "));
      }
      if (await p.getByTestId("club-swing").count()) assert.doesNotMatch(await p.getByTestId("club-swing").innerText(), /play-?off/i);
      assert.equal(await p.locator(".club-profile h1 + *").count(), 0);
      assert.match(await p.title(), /MLS Cup/);
      // A league without a play-off has none.
      await p.goto(`${BASE_URL}${first("premier-league")}`);
      assert.equal(await p.getByTestId("club-playoff").count(), 0);
      await p.close();
    });

    await step("match pages: odds, scores, dice, what each result means, played games, SEO, card, redirects, sitemap", async () => {
      const sitemap = await fullSitemap(BASE_URL);
      // Match pages are out of the sitemap (src/lib/indexPolicy.ts): the games inside the window, from the club pages' links.
      const urls = await windowGames(page.request, "premier-league");
      assert.ok(urls.length > 0, "games inside the window");
      assert.ok(!/\/match\//.test(sitemap), "no match page in the sitemap");
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      // An upcoming game.
      let upcoming;
      for (const url of urls.reverse()) {
        await p.goto(`${BASE_URL}${url}`);
        if ((await p.getByTestId("match-page").getAttribute("data-state")) === "upcoming") {
          upcoming = url;
          break;
        }
      }
      assert.ok(upcoming, "an upcoming game");
      // One short H1 (the two clubs, with crests), the wording under it.
      assert.equal(await p.locator("h1").count(), 1);
      assert.match((await p.locator("h1").innerText()).replace(/\s+/g, " ").trim(), /^\S.* vs \S.*$/);
      // Crests only (an <img>, or a disc for a club without one), not the phone's short names (aria-hidden spans).
      assert.equal(await p.locator("h1 img, h1 .team-disc").count(), 2, "both crests");
      assert.match(await p.getByTestId("match-subtitle").innerText(), /^Prediction, odds and simulated scores · Premier League · Matchday \d+$/);
      assert.match(await p.title(), /^.+ vs .+ prediction \(\d{1,2} [A-Z][a-z]{2} \d{4}\): odds and simulated scores \| FootSimu$/);
      assert.match(await p.locator('meta[name="description"]').getAttribute("content"), / win \d+%, draw \d+%, .+ win \d+%\. Expected goals \d\.\d–\d\.\d/);
      assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), `https://footsimu.com${upcoming}`);
      for (const [lang, path] of [["en", "en"], ["pt", "pt"], ["es", "es"]]) {
        assert.equal(await p.locator(`link[rel="alternate"][hreflang="${lang}"]`).getAttribute("href"), `https://footsimu.com${upcoming.replace(/^\/en/, `/${path}`)}`);
      }
      assert.match(await p.locator('meta[property="og:image"]').getAttribute("content"), /\/match\/[a-z0-9-]+\/opengraph-image/);
      const ld = JSON.parse(await p.locator('script[type="application/ld+json"]').first().textContent());
      assert.equal(ld["@graph"][0]["@type"], "SportsEvent");
      assert.ok(ld["@graph"][0].homeTeam.name && ld["@graph"][0].awayTeam.name && ld["@graph"][0].startDate);
      // Odds adding up to about 100%, five scores, expected goals.
      const odds = await p.locator('[data-testid="match-prediction"] [data-outcome]').allInnerTexts();
      const total = odds.map((x) => Number(x.match(/(\d+)%/)[1])).reduce((a, b) => a + b, 0);
      assert.ok(total >= 98 && total <= 102, String(total));
      assert.equal(await p.locator('[data-testid="match-scores"] li').count(), 5);
      assert.match(await p.getByTestId("match-xg").innerText(), /\d\.\d\d\s*–\s*\d\.\d\d/);
      // The verdict: who's favoured (or a draw, or too close to call), then the likeliest score and the expected goals.
      assert.match(
        await p.getByTestId("match-verdict").innerText(),
        /^(\S.* are the favourites\.|\S.* are slight favourites\.|Too close to call\.|A draw is the likeliest outcome\.) The model's likeliest score is \d+–\d+ \(\d+%\), with expected goals of \d\.\d\d for \S.* and \d\.\d\d for \S.*\.$/,
      );
      // What each result means: loaded after the page (a placeholder until then), rows for both clubs.
      await p.getByTestId("match-impact").waitFor({ timeout: 60_000 });
      assert.equal(await p.getByTestId("match-impact-loading").count(), 0);
      assert.ok((await p.getByTestId("match-impact-row").count()) >= 2);
      // Its own address: JSON, kept by the CDN, not for search engines; an unknown game's is a 404.
      const askedAt = Date.now();
      const impact = await p.request.get(`${new URL(p.url()).pathname}/impact`.replace(/^/, BASE_URL));
      assert.equal(impact.status(), 200);
      assert.match(impact.headers()["content-type"], /application\/json/);
      assert.equal(impact.headers()["x-robots-tag"], "noindex");
      // Kept by the CDN by its kick-off: three hours within 48 hours of it, longer further off (impactCacheControl).
      await assertImpactCacheControl(impact.headers()["cache-control"], ld["@graph"][0].startDate, askedAt, Date.now(), "impact");
      const numbers = await impact.json();
      assert.ok(numbers.rows.length >= 2);
      // The same numbers in every language, each in its own words.
      const other = await (await p.request.get(`${BASE_URL}${new URL(p.url()).pathname.replace(/^\/en\//, "/pt/")}/impact`)).json();
      assert.deepEqual(other.heads.map((h) => h.score), numbers.heads.map((h) => h.score));
      assert.deepEqual(other.rows.map((r) => r.cells.map((c) => c.change.tone)), numbers.rows.map((r) => r.cells.map((c) => c.change.tone)));
      assert.notEqual(other.note, numbers.note);
      assert.equal((await p.request.get(`${BASE_URL}/en/premier-league/match/nobody-vs-nobody-2026-01-01/impact`)).status(), 404);
      // The dice: one of the likeliest scores, another one each roll.
      const dice = p.getByTestId("match-dice");
      await dice.click();
      const first = await p.getByTestId("match-dice-result").innerText();
      assert.match(first, /\d+–\d+/);
      await dice.click();
      await p.waitForFunction(() => document.querySelector('[data-testid="match-dice-result"]').dataset.rolls === "2");
      assert.notEqual(await p.getByTestId("match-dice-result").innerText(), first, "a re-roll gives another score");
      // Links: both club pages and the league.
      assert.equal(await p.locator('[data-testid="match-scoreboard"] [data-testid="match-club-link"]').count(), 2);
      assert.equal(await p.getByTestId("match-simulate").getAttribute("href"), "/en/premier-league");
      assert.equal((await p.request.get(`${BASE_URL}${upcoming}/opengraph-image`)).headers()["content-type"], "image/png");
      // Portuguese and Spanish.
      await p.goto(`${BASE_URL}${upcoming.replace(/^\/en/, "/pt")}`);
      assert.match(await p.getByTestId("match-subtitle").innerText(), /^Palpite, probabilidades e placares simulados · Premier League · Rodada \d+$/);
      await p.goto(`${BASE_URL}${upcoming.replace(/^\/en/, "/es")}`);
      assert.match(await p.getByTestId("match-subtitle").innerText(), /^Pronóstico, probabilidades y marcadores simulados · Premier League · Jornada \d+$/);
      // A played game: the final score on top, the pre-match odds kept, no "what it means".
      // A past round's games: the league page and the club pages link only the games to come, the past rounds' odds
      // reports (from the archive) link every game of their round.
      let playedUrl;
      await p.goto(`${BASE_URL}/en/premier-league/odds`);
      const archive = await p.$$eval('[data-testid="odds-archive"] a', (as) => as.map((a) => a.getAttribute("href")));
      for (const round of archive.slice(0, 6)) {
        if (playedUrl) break;
        await p.goto(`${BASE_URL}${round}`);
        const previews = await p.locator('a[href*="/premier-league/match/"]').evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute("href")))]);
        for (const url of previews) {
          await p.goto(`${BASE_URL}${url}`);
          if ((await p.getByTestId("match-page").getAttribute("data-state")) === "played") {
            playedUrl = url;
            break;
          }
        }
      }
      assert.ok(playedUrl, "a played game");
      assert.match(await p.getByTestId("match-final-score").innerText(), /^\d+–\d+$/);
      assert.match(await p.locator('[data-testid="match-prediction"] h2').innerText(), /^Pre-match prediction$/);
      assert.equal(await p.getByTestId("match-verdict").count(), 0, "played: no verdict");
      assert.match(await p.getByTestId("match-subtitle").innerText(), /^Final score and pre-match prediction · Premier League · Matchday \d+$/);
      assert.match(await p.title(), /^.+ \d+–\d+ .+ \(.+\): result and pre-match prediction \| FootSimu$/);
      assert.equal(await p.getByTestId("match-impact").count(), 0);
      assert.equal(await p.getByTestId("match-impact-loading").count(), 0, "played: no placeholder either");
      // Played: no dice (it has its real score).
      assert.equal(await p.getByTestId("match-dice").count(), 0);
      assert.equal(await p.locator('nav[aria-label="Breadcrumb"]').count(), 1);
      // Out of search (MATCH_PAGES_INDEXED, src/lib/indexPolicy.ts), even inside the window.
      assert.match(await p.locator('meta[name="robots"]').getAttribute("content"), /noindex,\s*follow/);
      // In every language, a page loads (200) with its canonical and hreflang, says `noindex, follow` (no googlebot
      // tag left saying otherwise) and isn't in the sitemap, inside the 7-day window or outside it.
      const DAY = 86_400_000;
      const slugDay = (url) => Date.parse(`${url.slice(-10)}T12:00:00Z`);
      const indexing = async (url, indexable, label) => {
        for (const [lang, path] of [["en", "en"], ["pt", "pt"], ["es", "es"]]) {
          const localized = url.replace(/^\/en/, `/${path}`);
          const res = await p.goto(`${BASE_URL}${localized}`);
          assert.equal(res.status(), 200, `${label} ${lang}`);
          assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), `https://footsimu.com${localized}`, `${label} ${lang} canonical`);
          for (const [hl, hp] of [["en", "en"], ["pt", "pt"], ["es", "es"], ["x-default", "en"]]) {
            assert.equal(await p.locator(`link[rel="alternate"][hreflang="${hl}"]`).getAttribute("href"), `https://footsimu.com${url.replace(/^\/en/, `/${hp}`)}`, `${label} ${lang} hreflang ${hl}`);
          }
          const robots = await p.locator('meta[name="robots"]').getAttribute("content");
          const googlebot = (await p.locator('meta[name="googlebot"]').count()) ? await p.locator('meta[name="googlebot"]').getAttribute("content") : null;
          if (indexable) {
            assert.doesNotMatch(robots ?? "", /noindex/, `${label} ${lang} robots`);
            assert.doesNotMatch(googlebot ?? "", /noindex/, `${label} ${lang} googlebot`);
            assert.ok(sitemap.includes(`https://footsimu.com${localized}<`), `${label} ${lang} in the sitemap`);
          } else {
            assert.match(robots ?? "", /^noindex,\s*follow$/, `${label} ${lang} robots`);
            assert.ok(googlebot === null || /noindex/.test(googlebot), `${label} ${lang} googlebot: ${googlebot}`);
            assert.ok(!sitemap.includes(`https://footsimu.com${localized}<`), `${label} ${lang} not in the sitemap`);
          }
        }
      };
      // A near upcoming game and a recent result (both from the club pages: within 7 days).
      assert.ok(slugDay(upcoming) <= Date.now() + 8 * DAY, `${upcoming} within a week`);
      assert.ok(slugDay(playedUrl) >= Date.now() - 8 * DAY, `${playedUrl} within a week`);
      await indexing(upcoming, false, "near upcoming");
      await indexing(playedUrl, false, "recent result");
      // An older result (over 7 days after kick-off): an earlier matchday's game, from the league page.
      await p.goto(`${BASE_URL}${playedUrl}`);
      const playedMatchday = Number((await p.getByTestId("match-subtitle").innerText()).match(/Matchday (\d+)$/)[1]);
      let olderUrl;
      for (let md = playedMatchday - 1; md >= 1 && !olderUrl; md--) {
        // (The league page links only the next round's games: an earlier round's come from its odds report.)
        const report = await p.goto(`${BASE_URL}/en/premier-league/odds/matchday-${md}`);
        if (report.status() !== 200) continue;
        const href = await p.locator('a[href*="/premier-league/match/"]').first().getAttribute("href").catch(() => null);
        if (href && slugDay(href) < Date.now() - 9 * DAY) olderUrl = href;
      }
      assert.ok(olderUrl, "a result over a week old");
      await indexing(olderUrl, false, "older result");
      // A game moved to another day: its old address redirects; an unknown one is a 404.
      const moved = await p.request.get(`${BASE_URL}${upcoming.replace(/\d{2}$/, (d) => String(Number(d) === 1 ? 2 : Number(d) - 1).padStart(2, "0"))}`, { maxRedirects: 0 });
      assert.equal(moved.status(), 308);
      // (`next start` sends an ISR page's redirect with the same Location twice; Playwright joins them.)
      assert.equal(new URL(moved.headers().location.split(", ")[0], BASE_URL).pathname, upcoming);
      assert.equal((await p.goto(`${BASE_URL}/en/premier-league/match/nobody-vs-noone-2026-11-08`)).status(), 404);
      // The clubs' other meeting is months away: no redirect to it, a 404.
      assert.equal((await p.goto(`${BASE_URL}${upcoming.replace(/\d{4}-\d{2}-\d{2}$/, "2027-05-20")}`)).status(), 404);
      // Far from today (over 7 days ahead): the page loads, asking not to be indexed.
      const leaguePage = await p.goto(`${BASE_URL}/en/premier-league`);
      assert.equal(leaguePage.status(), 200);
      // The last matchday: far ahead.
      const matchdays = p.getByTestId("matchday-select");
      if (await matchdays.count()) {
        const last = await matchdays.locator("option").last().getAttribute("value");
        await matchdays.selectOption(last);
      }
      // (The league page links no far game: its address is built from the row's clubs and kick-off day, as the page does.)
      const farRow = p.locator('[data-testid="fixtures"] [data-testid="match-row"]').last();
      const farClubs = await farRow.locator('[data-testid="club-link"]').evaluateAll((as) => as.map((a) => a.getAttribute("href").split("/").pop()));
      const farDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(await farRow.getByTestId("kickoff").getAttribute("data-utc")));
      const farHref = `/en/premier-league/match/${farClubs[0]}-vs-${farClubs[1]}-${farDay}`;
      assert.ok(slugDay(farHref) > Date.now() + 8 * DAY, `${farHref} over a week ahead`);
      const far = await p.goto(`${BASE_URL}${farHref}`);
      assert.equal(far.status(), 200);
      assert.match(await p.locator('meta[name="robots"]').getAttribute("content"), /noindex,\s*follow/);
      assert.ok(!sitemap.includes(`https://footsimu.com${farHref}<`), "not in the sitemap");
      await indexing(farHref, false, "far upcoming");
      // Breadcrumb label in Portuguese and Spanish.
      await p.goto(`${BASE_URL}${upcoming.replace(/^\/en/, "/pt")}`);
      assert.equal(await p.locator('nav[aria-label="Trilha de navegação"]').count(), 1);
      await p.goto(`${BASE_URL}${upcoming.replace(/^\/en/, "/es")}`);
      assert.equal(await p.locator('nav[aria-label="Ruta de navegación"]').count(), 1);
      // From a club page's fixture list: only games inside the window are links; the rest are plain text.
      const club = (await clubPaths(p.request, "premier-league"))[0];
      await p.goto(`${BASE_URL}${club}`);
      const clubLinks = await p.locator('[data-testid="club-fixture"] [data-testid="club-match-link"]').evaluateAll((links) => links.map((a) => a.getAttribute("href")));
      assert.ok(clubLinks.length > 0);
      for (const href of clubLinks) {
        assert.match(href, /^\/en\/premier-league\/match\/[a-z0-9-]+-vs-[a-z0-9-]+-\d{4}-\d{2}-\d{2}$/);
        assert.ok(urls.includes(href), `${href} is in the window`);
        assert.ok(!sitemap.includes(`https://footsimu.com${href}<`), `${href} not in the sitemap`);
      }
      assert.ok((await p.getByTestId("club-fixture").count()) > clubLinks.length, "later games are plain text");
      await p.close();
      // Phones: nothing past the screen's edge (element edges: a phone viewport widens to fit its content);
      // each result's column headed by one line (the winner's crest and the score).
      for (const width of [320, 360, 390]) {
        const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
        const m = await ctx.newPage();
        await m.goto(`${BASE_URL}${upcoming}`);
        await m.getByTestId("match-impact").waitFor({ timeout: 60_000 });
        // (Screen-reader-only content, like the H1 on phones, is clipped: not counted.)
        const right = await m.evaluate(() => Math.max(...[...document.querySelectorAll("body *")].filter((e) => !e.closest(".sr-only")).map((e) => e.getBoundingClientRect().right)));
        // Phones: the H1 shows, each club's (short) name on one line; its text has both full names.
        assert.equal(await m.locator("h1").count(), 1);
        assert.ok((await m.locator("h1").isVisible()) && (await m.locator("h1").boundingBox()).width > 100, `${width}px: a visible H1`);
        // (Each name shown is a .truncate span: the short name, or the full one where it's the same.)
        const lines = await m.locator("h1 .truncate").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
        assert.equal(lines.length, 2, `${width}px: two names`);
        for (const l of lines) assert.ok(l < 1.5, `${width}px: a club's name on one line (${l} lines)`);
        const ld = JSON.parse(await m.locator('script[type="application/ld+json"]').first().textContent())["@graph"][0];
        const h1Text = await m.locator("h1").textContent();
        assert.ok(h1Text.includes(ld.homeTeam.name) && h1Text.includes(ld.awayTeam.name), `${width}px: both full names in the H1 (${h1Text})`);
        assert.ok(right <= width + 0.5, `${width}px: content reaches ${right}px`);
        const heads = await m.getByTestId("match-impact-head").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
        assert.equal(heads.length, 3);
        for (const h of heads) assert.ok(h <= 20, `${width}px: a result's header is one line (${h}px)`);
        await ctx.close();
      }
      // The league page's fixture rows on a phone (under the table): the preview link and the dice, 44px each, apart.
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const m = await ctx.newPage();
      await m.goto(`${BASE_URL}/en/premier-league`);
      const row = m.locator('[data-testid="match-row"]').filter({ has: m.locator('svg[data-icon="dices"]') }).first();
      await row.waitFor();
      const boxes = await Promise.all([row.getByRole("link", { name: "Match preview" }).boundingBox(), row.getByRole("button", { name: "Simulate this match" }).boundingBox()]);
      for (const box of boxes) assert.ok(box.width >= 44 && box.height >= 44, `tap target ${box.width}×${box.height}`);
      assert.ok(boxes[0].x + boxes[0].width <= boxes[1].x, "side by side, not overlapping");
      await ctx.close();
    });

    await step("projected final table: one club per place, round by round, the round picker, fits a phone", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/premier-league`);
      await p.waitForLoadState("networkidle");
      // Its own view, one click from the table.
      await p.getByRole("tab", { name: "Projected" }).click();
      assert.match(p.url(), /#projected$/);
      const section = p.getByTestId("projected");
      assert.equal(await section.locator("h2").innerText(), "Projected final table");
      const places = async () => (await section.locator('[data-testid="projected-table"] tbody tr td:first-child').allInnerTexts()).map(Number);
      assert.deepEqual(await places(), Array.from({ length: 20 }, (_, i) => i + 1));
      // Every club links to its page.
      assert.equal(await section.locator('[data-testid="projected-row"] a[href^="/en/premier-league/team/"]').count(), 20);
      // Round by round, its own view: a column per round, a row per club, every round's places 1–20 once each.
      await p.getByRole("tab", { name: "Round by round" }).click();
      assert.match(p.url(), /#rounds$/);
      const grid = section.getByTestId("projected-grid");
      assert.ok(await grid.isVisible(), "the grid shows");
      const columns = await grid.locator("thead th button").count();
      assert.ok(columns > 1, `${columns} rounds`);
      assert.equal(await grid.locator("tbody tr").count(), 20);
      const first = (await grid.locator("tbody tr").evaluateAll((rows) => rows.map((r) => r.querySelectorAll("td")[0].textContent))).map(Number).sort((a, b) => a - b);
      assert.deepEqual(first, Array.from({ length: 20 }, (_, i) => i + 1));
      // A round from the grid: its table, in the Projected view.
      await grid.locator("thead th button").first().click();
      assert.match(p.url(), /#projected$/);
      const select = section.getByTestId("projected-round");
      assert.ok(await select.isVisible());
      assert.equal(await select.inputValue(), "0");
      // The picker: forward to the latest, back a round.
      await select.selectOption(String(columns - 1));
      assert.ok(await section.getByTestId("projected-next").isDisabled());
      await section.getByTestId("projected-previous").click();
      assert.equal(await select.inputValue(), String(columns - 2));
      await select.selectOption("0");
      assert.ok(await section.getByTestId("projected-previous").isDisabled());
      assert.deepEqual((await places()).sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
      await p.close();
      // Phones: the page doesn't scroll sideways (the grid scrolls inside its box).
      const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true });
      const phone = await ctx.newPage();
      await phone.goto(`${BASE_URL}/pt/premier-league`);
      await phone.waitForLoadState("networkidle");
      await phone.getByRole("tab", { name: "Projeção" }).tap();
      assert.equal(await phone.getByTestId("projected").locator("h2").innerText(), "Classificação final projetada");
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 360, "no sideways scroll at 360px");
      await ctx.close();
    });

    await step("odds reports: latest and per round, movers, table, key game, race chart, SEO, card, hub, nav, sitemap", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      // From the league page and the main menu.
      await p.goto(`${BASE_URL}/en/premier-league`);
      assert.equal(await p.getByTestId("league-latest-odds").getAttribute("href"), "/en/premier-league/odds");
      assert.match(await p.getByTestId("league-latest-odds").innerText(), /^Latest odds: what changed after Matchday \d+$/);
      assert.equal(await p.getByTestId("nav-career").getAttribute("href"), "/en/career");
      await p.getByTestId("league-latest-odds").click();
      await p.waitForURL(`${BASE_URL}/en/premier-league/odds`);
      await p.goto(`${BASE_URL}/en/premier-league/odds`);
      assert.equal(await p.locator("h1").count(), 1);
      const h1 = await p.locator("h1").innerText();
      const round = Number(h1.match(/^Premier League title odds after Matchday (\d+)$/)[1]);
      assert.match(await p.title(), new RegExp(`^Latest Premier League odds: what changed after Matchday ${round} \\| FootSimu$`));
      assert.match(await p.locator('meta[name="description"]').getAttribute("content"), /who rose and who fell after Matchday \d+\. .+ lead the title race at \d+%/);
      assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), "https://footsimu.com/en/premier-league/odds");
      assert.equal(await p.locator('link[rel="alternate"][hreflang="pt"]').getAttribute("href"), "https://footsimu.com/pt/premier-league/odds");
      assert.match(await p.locator('meta[property="og:image"]').getAttribute("content"), /\/premier-league\/odds\/opengraph-image/);
      const ld = JSON.parse(await p.locator('script[type="application/ld+json"]').first().textContent());
      assert.equal(ld["@graph"][0]["@type"], "Article");
      assert.equal(ld["@graph"][0].headline, h1);
      assert.match(ld["@graph"][0].datePublished, /^\d{4}-\d{2}-\d{2}$/);
      // Risers and fallers: title, Champions League, relegation; Lucide arrows, no emojis.
      assert.deepEqual(await p.getByTestId("odds-category").evaluateAll((els) => els.map((e) => e.dataset.kind)), ["title", "continental", "relegation"]);
      assert.ok((await p.getByTestId("odds-mover").count()) > 0);
      assert.ok((await p.locator('[data-testid="odds-movers"] svg[data-icon="trending-up"]').count()) > 0);
      assert.ok((await p.locator('[data-testid="odds-movers"] svg[data-icon="trending-down"]').count()) > 0);
      assert.doesNotMatch(await p.locator("main").innerText(), /\p{Extended_Pictographic}/u, "no emojis");
      await p.getByTestId("odds-category").first().locator("summary").click();
      assert.ok(await p.getByTestId("odds-sentences").first().isVisible());
      assert.match(await p.locator('[data-testid="odds-sentences"]').first().innerText(), /chances (rose|fell) from \d+% to \d+%\./);
      // Every club, the key game with its match page, the race.
      assert.equal(await p.getByTestId("odds-row").count(), 20);
      const chances = p.getByTestId("odds-table");
      const titleColumn = chances.getByTestId("odds-column").first();
      await titleColumn.click();
      const titleShares = () => chances.locator("tbody tr td:nth-child(4) .report-track i").evaluateAll((bars) => bars.map((bar) => parseFloat(bar.style.width)));
      const descending = await titleShares();
      assert.equal(descending.length, 20);
      assert.deepEqual(descending, [...descending].sort((a, b) => b - a));
      await titleColumn.click();
      assert.deepEqual(await titleShares(), [...descending].reverse());
      await chances.locator("th:first-child button").click();
      assert.equal(await chances.locator("tbody td").first().innerText(), "1");
      assert.match(await p.getByTestId("odds-result-link").getAttribute("href"), /^\/en\/premier-league\/match\/[a-z0-9-]+-vs-[a-z0-9-]+-\d{4}-\d{2}-\d{2}$/);
      assert.match(await p.getByTestId("odds-result-score").innerText(), /^\d+–\d+$/);
      assert.equal(await p.locator('[data-testid="race-legend"] li').count(), 5);
      const archive = await p.locator('[data-testid="odds-archive"] a').evaluateAll((links) => links.map((a) => a.getAttribute("href")));
      assert.ok(archive.length >= 2);
      assert.equal(await p.locator('[data-testid="race-table"] tbody tr').count(), archive.length);
      assert.equal(archive[0], `/en/premier-league/odds/matchday-${round}`);
      // An earlier round's own page.
      await p.goto(`${BASE_URL}${archive[1]}`);
      const earlier = Number(archive[1].match(/matchday-(\d+)$/)[1]);
      assert.equal(await p.locator("h1").innerText(), `Premier League title odds after Matchday ${earlier}`);
      assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), `https://footsimu.com${archive[1]}`);
      assert.match(await p.title(), new RegExp(`^Premier League title odds after Matchday ${earlier} \\(\\d{4}(/\\d{2})?\\) \\| FootSimu$`));
      assert.equal((await p.request.get(`${BASE_URL}${archive[1]}/opengraph-image`)).headers()["content-type"], "image/png");
      // Only the latest report is in search (issue #171): an earlier round loads, but says noindex, follow.
      assert.match(await p.locator('meta[name="robots"]').getAttribute("content"), /^noindex,\s*follow$/);
      // The season's first report: nothing to compare with, so no changes, its own description, noindex, not in the sitemap.
      const first = archive.at(-1);
      await p.goto(`${BASE_URL}${first}`);
      assert.match(await p.locator('meta[name="robots"]').getAttribute("content"), /noindex,\s*follow/);
      const firstDescription = await p.locator('meta[name="description"]').getAttribute("content");
      assert.doesNotMatch(firstDescription, /rose|fell|since the last round/);
      // Short enough for a search result (issue #182): the round and the race's leader.
      assert.match(firstDescription, /^Premier League .+: every club's chances after Matchday \d+\. .+ lead the .+ at \d+%\.$/);
      assert.ok(firstDescription.length <= 160, firstDescription);
      assert.equal(await p.locator('meta[property="og:description"]').getAttribute("content"), firstDescription);
      assert.match(await p.getByTestId("odds-movers").innerText(), /first report/);
      assert.equal(await p.locator('[data-testid="odds-table"] svg[data-icon^="trending"]').count(), 0, "no changes");
      assert.doesNotMatch(await p.getByTestId("odds-table").innerText(), /±0/, "no made-up ±0");
      const firstMap = await fullSitemap(BASE_URL);
      assert.ok(!firstMap.includes(`https://footsimu.com${first}<`), "the first report isn't in the sitemap");
      // The latest round's own page is /odds' twin: its canonical and hreflang point there, and it isn't in the sitemap.
      assert.ok(!firstMap.includes(`https://footsimu.com${archive[0]}<`), "the latest round's page isn't");
      await p.goto(`${BASE_URL}${archive[0]}`);
      assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), "https://footsimu.com/en/premier-league/odds");
      assert.equal(await p.locator('link[rel="alternate"][hreflang="pt"]').getAttribute("href"), "https://footsimu.com/pt/premier-league/odds");
      assert.equal(await p.locator('meta[name="robots"][content*="noindex"]').count(), 0);
      // Every round before the latest (src/lib/indexPolicy.ts: ODDS_ARCHIVE_INDEXED_ROUNDS = 0): they load, noindex,
      // out of the sitemap, in every language; the sitemap lists no round report at all, only each league's /odds.
      assert.doesNotMatch(firstMap, /\/odds\/matchday-\d+</, "no round report in the sitemap");
      assert.match(firstMap, /footsimu\.com\/en\/premier-league\/odds</, "the latest report (/odds) is listed");
      for (const path of archive.slice(1, 3)) {
        for (const locale of ["en", "pt", "es"]) {
          const localized = path.replace(/^\/en/, `/${locale}`);
          assert.equal((await p.goto(`${BASE_URL}${localized}`)).status(), 200, localized);
          assert.match(await p.locator('meta[name="robots"]').getAttribute("content"), /noindex,\s*follow/, localized);
          assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), `https://footsimu.com${localized}`);
          assert.ok(!firstMap.includes(`https://footsimu.com${localized}<`), `${localized} not in the sitemap`);
        }
      }
      // The latest (/odds) stays indexable in every language.
      for (const locale of ["en", "pt", "es"]) {
        await p.goto(`${BASE_URL}/${locale}/premier-league/odds`);
        assert.equal(await p.locator('meta[name="robots"][content*="noindex"]').count(), 0, `${locale}/odds indexable`);
      }
      // Portuguese and Spanish.
      await p.goto(`${BASE_URL}/pt/premier-league/odds`);
      assert.match(await p.locator("h1").innerText(), /^Premier League: chances de título após a Rodada \d+$/);
      await p.goto(`${BASE_URL}/es/premier-league/odds`);
      assert.match(await p.locator("h1").innerText(), /^Premier League: probabilidades de título tras la Jornada \d+$/);
      // No such round, or no reports (a continental competition): 404.
      assert.equal((await p.goto(`${BASE_URL}/en/premier-league/odds/matchday-999`)).status(), 404);
      assert.equal((await p.goto(`${BASE_URL}/en/champions-league/odds`)).status(), 404);
      // The hub: every domestic league's latest report.
      await p.goto(`${BASE_URL}/en/odds`);
      assert.equal(await p.locator("h1").count(), 1);
      assert.ok((await p.getByTestId("odds-hub-item").count()) >= 30);
      // In the sitemap: the hub and each league's latest report (/odds), no round report (issue #171).
      const sitemap = await fullSitemap(BASE_URL);
      for (const path of ["/en/odds", "/pt/premier-league/odds", "/es/premier-league/odds"]) assert.ok(sitemap.includes(`https://footsimu.com${path}<`), path);
      assert.equal([...sitemap.matchAll(/<loc>https:\/\/footsimu\.com\/[a-z]{2}\/[^<]+\/odds\/matchday-\d+<\/loc>/g)].length, 0, "no round report");
      await p.close();
      // Phones: nothing past the screen's edge; the menu's link.
      for (const width of [360, 390]) {
        const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
        const m = await ctx.newPage();
        for (const path of ["/en/premier-league/odds", "/pt/premier-league/odds", "/es/j1-league/odds", "/pt/odds"]) {
          await m.goto(`${BASE_URL}${path}`);
          const right = await m.evaluate(() => Math.max(...[...document.querySelectorAll("body *")].filter((e) => !e.closest(".sr-only, details:not([open])")).map((e) => e.getBoundingClientRect().right)));
          assert.ok(right <= width + 0.5, `${path} at ${width}px reaches ${right}px`);
          // The table's column names fit, in whole words ("Rebaix." on phones in Portuguese).
          const cut = await m.getByTestId("odds-column").evaluateAll((cols) => cols.filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent));
          assert.deepEqual(cut, [], `${path} at ${width}px`);
        }
        await m.getByTestId("mobile-menu-button").click();
        assert.equal(await m.getByTestId("mobile-career").getAttribute("href"), "/pt/career");
        await ctx.close();
      }
    });

    await step("share cards: each report's biggest-movers card, the club card on club pages, with their share menus", async () => {
      /** A PNG's width and height, from its header. */
      const pngSize = async (res) => {
        const bytes = Buffer.from(await res.body());
        assert.equal(bytes.subarray(1, 4).toString(), "PNG");
        return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
      };
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/premier-league/odds`);
      const round = await p.getByTestId("odds-report").getAttribute("data-round");
      const roundPath = `/en/premier-league/odds/matchday-${round}`;
      // In the "Biggest risers and fallers" section: the card as it's shared, the round's own (cached by its round).
      const block = p.locator('[data-testid="odds-movers"] [data-testid="odds-movers-share"]');
      await block.scrollIntoViewIfNeeded();
      const img = block.getByTestId("odds-movers-share-image");
      assert.equal(await img.getAttribute("src"), `${roundPath}/movers-image`);
      await p.waitForFunction((el) => el.complete && el.naturalWidth > 0, await img.elementHandle(), { timeout: 60000 });
      assert.deepEqual(await img.evaluate((el) => [el.naturalWidth, el.naturalHeight]), [1200, 630]);
      assert.match(await block.innerText(), /Share the biggest movers/);
      await block.locator('[data-testid="share-button"]:visible').click();
      const menu = block.getByTestId("share-menu");
      await menu.waitFor();
      assert.equal(await menu.getByTestId("share-download").getAttribute("href"), `${roundPath}/movers-image`);
      assert.equal(await menu.getByTestId("share-download").getAttribute("download"), `footsimu-premier-league-matchday-${round}-movers.png`);
      // The link shared is the round's report (the movers card stays that round's).
      assert.ok((await menu.getByTestId("share-x").getAttribute("href")).includes(encodeURIComponent(`${BASE_URL}${roundPath}`)));
      await p.keyboard.press("Escape");
      // The image: a 1200×630 PNG in every language, kept as long as the share cards (a round's report never changes).
      for (const locale of ["en", "pt", "es"]) {
        const res = await p.request.get(`${BASE_URL}/${locale}/premier-league/odds/matchday-${round}/movers-image`);
        assert.equal(res.status(), 200, locale);
        assert.equal(res.headers()["content-type"], "image/png");
        assert.match(res.headers()["cache-control"], /s-maxage=31536000/);
        assert.deepEqual(await pngSize(res), [1200, 630]);
      }
      // A second division (title, promotion, relegation): its card too.
      await p.goto(`${BASE_URL}/en/championship/odds`);
      const elcRound = await p.getByTestId("odds-report").getAttribute("data-round");
      const elc = await p.request.get(`${BASE_URL}/en/championship/odds/matchday-${elcRound}/movers-image`);
      assert.equal(elc.status(), 200);
      assert.deepEqual(await pngSize(elc), [1200, 630]);
      await p.goto(`${BASE_URL}/en/premier-league/odds`);
      // Unknown rounds and leagues without reports: 404.
      for (const path of ["/en/premier-league/odds/matchday-999/movers-image", "/en/premier-league/odds/round-1/movers-image", "/en/champions-league/odds/matchday-1/movers-image"]) {
        assert.equal((await p.request.get(`${BASE_URL}${path}`)).status(), 404, path);
      }
      // The season's first report has no changes: no movers card offered, and its address gives the report's card.
      const archive = await p.locator('[data-testid="odds-archive"] a').evaluateAll((links) => links.map((a) => a.getAttribute("href")));
      await p.goto(`${BASE_URL}${archive.at(-1)}`);
      assert.equal(await p.getByTestId("odds-movers-share").count(), 0);
      const firstCard = await p.request.get(`${BASE_URL}${archive.at(-1)}/movers-image`);
      assert.equal(firstCard.status(), 200);
      assert.deepEqual(await pngSize(firstCard), [1200, 630]);
      // Not pages: none of them in the sitemap.
      const sitemap = await fullSitemap(BASE_URL);
      assert.doesNotMatch(sitemap, /movers-image|opengraph-image/);

      // A club page: its card in the Projections tab (issue #254), with the share menu (as well as the one in its header).
      const club = sitemap.match(/https:\/\/footsimu\.com(\/en\/premier-league\/team\/[a-z0-9-]+)</)[1];
      const slug = club.split("/").at(-1);
      await p.goto(`${BASE_URL}${club}#projections`);
      const clubBlock = p.locator('#projections [data-testid="club-share-card"]');
      await clubBlock.scrollIntoViewIfNeeded();
      const clubImg = clubBlock.getByTestId("club-share-card-image");
      assert.equal(await clubImg.getAttribute("src"), `${club}/opengraph-image`);
      await p.waitForFunction((el) => el.complete && el.naturalWidth > 0, await clubImg.elementHandle(), { timeout: 60000 });
      assert.deepEqual(await clubImg.evaluate((el) => [el.naturalWidth, el.naturalHeight]), [1200, 630]);
      assert.match(await clubBlock.innerText(), /^Share .+'s chances/);
      await clubBlock.locator('[data-testid="share-button"]:visible').click();
      assert.equal(await clubBlock.getByTestId("share-download").getAttribute("download"), `footsimu-premier-league-${slug}.png`);
      assert.equal(await clubBlock.getByTestId("share-download").getAttribute("href"), `${club}/opengraph-image`);
      await p.keyboard.press("Escape");
      assert.equal(await p.locator('header [data-testid="share-button"]:visible').count(), 1, "the header's share stays");
      await p.close();

      // Phones: one tap on the club's card shares its page; the card itself goes straight to the share sheet.
      const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true });
      await ctx.addInitScript(() => {
        window.__shares = [];
        navigator.share = async (data) => { window.__shares.push({ ...data, files: data.files?.map((f) => f.name) ?? [] }); };
        navigator.canShare = (data) => Boolean(data?.files);
      });
      const phone = await ctx.newPage();
      await phone.goto(`${BASE_URL}${club}#projections`);
      const bar = phone.locator('[data-testid="club-share-card"] [data-testid="share-bar"]');
      await bar.scrollIntoViewIfNeeded();
      assert.ok((await bar.getByTestId("share-button").boundingBox()).height >= 44);
      await bar.getByTestId("share-button").tap();
      await phone.waitForFunction(() => window.__shares.length === 1);
      assert.equal(await phone.evaluate(() => window.__shares[0].url), `${BASE_URL}${club}`);
      await bar.getByTestId("share-image").tap();
      await phone.waitForFunction(() => window.__shares.length === 2, null, { timeout: 60000 });
      assert.deepEqual(await phone.evaluate(() => window.__shares[1].files), [`footsimu-premier-league-${slug}.png`]);
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 360, "no sideways scroll");
      // The report's movers card on a phone.
      await phone.goto(`${BASE_URL}/en/premier-league/odds`);
      const moversBar = phone.locator('[data-testid="odds-movers-share"] [data-testid="share-bar"]');
      await moversBar.scrollIntoViewIfNeeded();
      await moversBar.getByTestId("share-image").tap();
      // (A new page: its own list of shares.)
      await phone.waitForFunction(() => window.__shares.length === 1, null, { timeout: 60000 });
      assert.deepEqual(await phone.evaluate(() => window.__shares[0].files), [`footsimu-premier-league-matchday-${round}-movers.png`]);
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 360, "no sideways scroll");
      await ctx.close();
    });

    await step("chances: each league race in the league page's Chances view, old chance pages redirected, a club's relegation chances, SEO, 404s, sitemap", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const jsonLd = async () => (await p.locator('script[type="application/ld+json"]').allTextContents()).flatMap((x) => { const d = JSON.parse(x); return d["@graph"] ?? [d]; });
      const noindex = async () => (await p.locator('meta[name="robots"][content*="noindex"]').count()) > 0;
      // The races are in the league page's server HTML, whichever view opens (issue #171: the chance pages folded in).
      for (const [locale, title] of [["en", /^Premier League \d{4}(\/\d{2})? title odds$/], ["pt", /^Premier League \d{4}(\/\d{2})?: chances de título$/], ["es", /^Premier League \d{4}(\/\d{2})?: probabilidades de título$/]]) {
        await p.goto(`${BASE_URL}/${locale}/premier-league`);
        const races = p.getByTestId("hub-chance");
        assert.deepEqual(await races.evaluateAll((els) => els.map((e) => [e.id, e.dataset.outcome])), [["chances-title", "title"], ["chances-relegation", "relegation"]], locale);
        assert.match(await races.first().locator("h3").textContent(), title, locale);
        // Each race: its heading, its sentence and only its three likeliest clubs (issue #173: the rest are in the table).
        for (const race of await races.all()) assert.equal(await race.getByTestId("chance-row").count(), 3, locale);
        assert.equal(await p.getByTestId("chance-rest").count(), 0);
        // The races' questions in the page's FAQ and its structured data.
        const faq = (await jsonLd()).find((d) => d["@type"] === "FAQPage").mainEntity.map((q) => q.name);
        if (locale === "en") {
          assert.ok(faq.some((q) => /^Who will win the Premier League \d{4}/.test(q)), "the title race's question");
          assert.ok(faq.some((q) => /^Who will be relegated from the Premier League/.test(q)), "the relegation race's question");
          assert.ok(faq.includes("Are these bookmakers' odds?"));
        }
        assert.equal(await noindex(), false, `${locale}: the league page is indexable`);
      }
      // The chips under the heading: to each race, in the Chances view.
      await p.goto(`${BASE_URL}/en/premier-league`);
      await p.locator('.sim[data-view="table"]').waitFor();
      const chips = p.locator('[data-testid="league-chances"] a');
      assert.deepEqual(await chips.evaluateAll((a) => a.map((x) => x.getAttribute("href"))), ["#chances-title", "#chances-relegation"]);
      assert.deepEqual(await chips.allInnerTexts(), ["Title chances", "Relegation chances"]);
      await chips.last().click();
      await p.locator('.sim[data-view="chances"]').waitFor();
      assert.equal(new URL(p.url()).hash, "#chances-relegation");
      const relegation = p.locator("#chances-relegation");
      assert.ok(await relegation.isVisible());
      await p.waitForFunction(() => { const r = document.getElementById("chances-relegation").getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; });
      // Every club with a chance, likeliest first, each linking to its club page (issue #225: not its noindex chance page).
      const rows = p.locator("#chances-title").getByTestId("chance-row");
      const pcts = (await rows.locator("span.tabular-nums.font-extrabold").allInnerTexts()).map((x) => (x.startsWith("<") ? 0.5 : Number.parseInt(x, 10)));
      for (let i = 1; i < pcts.length; i++) assert.ok(pcts[i - 1] >= pcts[i], "likeliest first");
      for (const href of await rows.locator("a").evaluateAll((a) => a.map((x) => x.getAttribute("href")))) assert.match(href, /^\/en\/premier-league\/team\/[a-z0-9-]+$/);
      assert.match(await p.locator("#chances-title p").first().innerText(), /^.+ win the title in (\d+|<1)% of 10,000 simulated seasons\. Next: .+ \((\d+|<1)%\)/);

      // The chances table (worked out in the browser): each club's name to its page, its average points to the latest
      // odds report; its title and relegation chances are plain numbers (issue #225: the chance pages are noindex),
      // with one link below the table to the races.
      for (const locale of ["en", "pt", "es"]) {
        await p.goto(`${BASE_URL}/${locale}/premier-league#chances`);
        const grid = p.getByTestId("chances");
        await grid.locator("tbody tr").first().waitFor();
        const rows = await grid.locator("tbody tr").evaluateAll((trs) =>
          trs.map((tr) => {
            const href = (sel) => tr.querySelector(`${sel} a`)?.getAttribute("href") ?? null;
            return { club: tr.querySelector("td a")?.getAttribute("href"), avg: href('[data-testid="avg-points"]'), title: href('[data-testid="title-chance"]'), titleText: tr.querySelector('[data-testid="title-chance"]').textContent, relegation: href('[data-testid="relegation-chance"]'), relegationText: tr.querySelector('[data-testid="relegation-chance"]').textContent, label: tr.querySelector('[data-testid="relegation-chance"] a')?.getAttribute("aria-label") };
          }),
        );
        assert.equal(rows.length, 20, locale);
        for (const r of rows) {
          assert.match(r.club, new RegExp(`^/${locale}/premier-league/team/[a-z0-9-]+$`), `${locale} club`);
          assert.equal(r.avg, `/${locale}/premier-league/odds`, `${locale} avg pts`);
          assert.equal(r.title, null, `${locale} title cell: no link`);
          assert.equal(r.relegation, null, `${locale} relegation cell: no link`);
        }
        assert.equal(await grid.locator('a[href*="/chances/"]').count(), 0, `${locale}: the table links no chance page`);
        assert.equal(await p.getByTestId("grid-races-link").count(), 1, `${locale}: one link to the races`);
        // Every link leads to a page that exists.
        const targets = [...new Set(rows.flatMap((r) => [r.club, r.avg]).filter(Boolean))];
        for (const href of targets.slice(0, 4)) {
          assert.equal((await p.request.get(`${BASE_URL}${href}`)).status(), 200, href);
        }
      }
      // Hover and focus: the link shows it (a solid underline, a ring), and it's a 36px target.
      const firstLink = p.locator('[data-testid="chances"] [data-testid="avg-points"] a').first();
      const box = await firstLink.boundingBox();
      assert.ok(box.height >= 35.5, `tap target ${box.height}px`);
      // MLS: its title is the MLS Cup, so "1st place" links nowhere (its clubs' MLS Cup chances are on their pages);
      // the play-offs link each club's play-off page.
      await p.goto(`${BASE_URL}/en/mls#chances`);
      const mls = p.getByTestId("chances");
      await mls.locator("tbody tr").first().waitFor();
      assert.equal(await mls.locator('[data-testid="title-chance"] a').count(), 0, "1st place isn't the title");
      assert.equal(await mls.locator('[data-testid="playoff-chance"] a').count(), 0, "the play-off chances link no chance page (issue #225)");
      // No scroll box of its own (issue #175): on desktop the chances table shows every row at full height and fits its
      // width (the final-position strip shrinks), in a 20-club league, a 24-club one, a split one and a continental one.
      const scrollers = (page, sel) =>
        page.locator(sel).evaluate((g) =>
          [g, ...g.querySelectorAll("*")]
            .filter((e) => { const s = getComputedStyle(e); return (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) || (/(auto|scroll)/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1); })
            .map((e) => `${e.className}: ${e.clientWidth}/${e.scrollWidth} x ${e.clientHeight}/${e.scrollHeight}`),
        );
      for (const width of [1024, 1366]) {
        const d = await browser.newPage({ viewport: { width, height: 900 } });
        for (const slug of ["premier-league", "championship", "mls", "champions-league"]) {
          await d.goto(`${BASE_URL}/en/${slug}#chances`);
          const grid = d.getByTestId("chances");
          await grid.locator("tbody tr").first().waitFor();
          assert.deepEqual(await scrollers(d, '[data-testid="chances"]'), [], `${slug} at ${width}px: no inner scroll`);
          // The league page's table follows the approved mockup (issue #257): its last column, not a strip, ends it.
          const fit = await grid.evaluate((g) => ({ table: g.querySelector("table").getBoundingClientRect().right, box: g.getBoundingClientRect().right, last: g.querySelector("tbody tr:last-child td:last-child").getBoundingClientRect().right }));
          assert.ok(fit.table <= fit.box + 0.5 && fit.last <= fit.box + 0.5, `${slug} at ${width}px: the last column inside the box (${JSON.stringify(fit)})`);
        }
        await d.close();
      }
      // Between 1024 and 1179px the fixtures rail sits beside the table and the card is narrower (576–656px): a table with
      // five number columns (the Brasileirão's Title, Libertadores, Sudamericana, Relegation) shows its final-position
      // strip only when the card has room for it (a container query), and never spills out (#175 follow-up). Six or more
      // (with the qualifying round, #195) halve the number columns' padding. With room to spare: the review's browser
      // draws text a little wider than this one, so the table must also fit with its text spaced 8% wider.
      for (const width of [1024, 1056, 1104, 1180, 1280, 1366]) {
        const d = await browser.newPage({ viewport: { width, height: 900 } });
        for (const slug of ["brasileirao", "championship"]) {
          for (const locale of ["en", "pt", "es"]) {
            await d.goto(`${BASE_URL}/${locale}/${slug}#chances`);
            const grid = d.getByTestId("chances");
            await grid.locator("tbody tr").first().waitFor();
            const fit = await grid.evaluate((g) => {
              const wrap = g.querySelector(".grid-wrap");
              const wider = () => {
                g.style.letterSpacing = "0.08em";
                const over = wrap.scrollWidth - wrap.clientWidth;
                g.style.letterSpacing = "";
                return over;
              };
              const right = g.getBoundingClientRect().right;
              const outside = [...g.querySelectorAll("tbody tr")].filter((r) => r.getBoundingClientRect().right > right + 0.5).length;
              const scrolling = [];
              for (let e = g.parentElement; e && e !== document.body; e = e.parentElement) {
                const s = getComputedStyle(e);
                if ((/(auto|scroll)/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1) || (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1 && e.contains(g))) scrolling.push(e.className);
              }
              return { over: wrap.scrollWidth - wrap.clientWidth, outside, scrolling, heads: [...g.querySelectorAll("thead th")].map((th) => th.textContent), wider: wider() };
            });
            const label = `${slug} ${locale} at ${width}px`;
            assert.ok(fit.over <= 1, `${label}: the table is ${fit.over}px wider than its card`);
            assert.ok(fit.wider <= 1, `${label}: with text 8% wider, the table is ${fit.wider}px wider than its card`);
            assert.equal(fit.outside, 0, `${label}: rows past the card's edge`);
            assert.deepEqual(fit.scrolling.filter((c) => !/sim-rail/.test(c)), [], `${label}: no scroll box around the table`);
            // The approved mockup (issue #257): the clubs, where they stand now, their average points and the outcome
            // columns, no final-position strip.
            assert.equal(fit.heads.length, slug === "brasileirao" ? 8 : 5, `${label}: the columns (${fit.heads.join(", ")})`);
          }
        }
        await d.close();
      }
      // Phones: a 20-club league fits a 360px screen in Portuguese (the longest headings); a table with more columns
      // (the Brasileirão's zones) slides sideways with no scrollbar and never up and down, its clubs pinned in view.
      const ph = await browser.newPage({ viewport: { width: 360, height: 760 } });
      await ph.goto(`${BASE_URL}/pt/premier-league#chances`);
      await ph.getByTestId("chances").locator("tbody tr").first().waitFor();
      assert.deepEqual(await scrollers(ph, '[data-testid="chances"]'), [], "PL at 360px: fits");
      await ph.goto(`${BASE_URL}/pt/brasileirao#chances`);
      await ph.getByTestId("chances").locator("tbody tr").first().waitFor();
      const wrap = await ph.locator('[data-testid="chances"] .grid-wrap').evaluate((w) => ({ y: w.scrollHeight - w.clientHeight, oy: getComputedStyle(w).overflowY, bar: getComputedStyle(w).scrollbarWidth, team: getComputedStyle(w.querySelector("tbody td")).position, name: w.querySelector("tbody td .grid-club").getBoundingClientRect().width }));
      assert.equal(wrap.oy, "hidden", "never up and down");
      assert.equal(wrap.bar, "none", "no scrollbar");
      assert.equal(wrap.team, "sticky", "the clubs stay in view");
      assert.ok(wrap.name >= 40, `a readable club name (${wrap.name}px)`);
      // The Brasileirão's places move with the cup and continental berths (issue #195): the qualifying round has its own
      // column, counted per simulated season. The sample data has no berth (no final decided), so the table keeps the
      // base places: 1st–4th Libertadores, 5th qualifying, 6th–11th Sul-Americana, 17th–20th relegation.
      const qualifying = ph.locator('[data-testid="chances"] thead th', { hasText: "Pré-Lib." });
      assert.equal(await qualifying.getAttribute("title"), "Pré-Libertadores");
      assert.equal(await ph.getByTestId("qualifying-chance").count(), 20);
      await ph.getByRole("tab", { name: "Tabela" }).click();
      const placesNow = await ph.getByTestId("standings-row").evaluateAll((rows) => rows.map((r) => r.dataset.zone));
      assert.deepEqual(placesNow, [...Array(4).fill("libertadores"), "libertadoresQualifying", ...Array(6).fill("sudamericana"), ...Array(5).fill(""), ...Array(4).fill("relegation")]);
      assert.equal(await ph.getByTestId("qualified-note").count(), 0);
      await ph.close();

      // A competition without club pages (the Champions League): no links in its table.
      await p.goto(`${BASE_URL}/en/champions-league#chances`);
      await p.getByTestId("chances").locator("tbody tr").first().waitFor();
      assert.equal(await p.getByTestId("chances").locator("a").count(), 0, "no club pages, no links");

      // The old chance pages: a permanent redirect (308) to their race, in the same language, for every outcome.
      for (const locale of ["en", "pt", "es"]) {
        for (const [slug, outcome] of [["premier-league", "title"], ["premier-league", "relegation"], ["championship", "promotion"], ["mls", "playoffs"]]) {
          const res = await p.request.get(`${BASE_URL}/${locale}/${slug}/chances/${outcome}`, { maxRedirects: 0 });
          assert.equal(res.status(), 308, `${locale} ${slug} ${outcome}`);
          assert.equal(res.headers()["location"], `/${locale}/${slug}#chances-${outcome}`, `${locale} ${slug} ${outcome}`);
        }
      }
      // Followed in a browser: the league page, its Chances view open at the race.
      await p.goto(`${BASE_URL}/es/premier-league/chances/relegation`);
      await p.waitForURL(`${BASE_URL}/es/premier-league#chances-relegation`);
      await p.locator('.sim[data-view="chances"]').waitFor();
      await p.waitForFunction(() => { const r = document.getElementById("chances-relegation").getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; });
      assert.match(await p.locator("#chances-relegation h3").innerText(), /: probabilidades de descenso$/);
      // The race's heading is never under the sticky header, tabs and actions (their height depends on the width and the
      // language), after the redirect from an old chance page.
      for (const width of [1024, 1366]) {
        for (const locale of ["en", "pt"]) {
          const w = await browser.newPage({ viewport: { width, height: 900 } });
          await w.goto(`${BASE_URL}/${locale}/premier-league/chances/relegation`);
          await w.locator('.sim[data-view="chances"]').waitFor();
          const clear = () => w.evaluate(() => {
            const h3 = document.querySelector("#chances-relegation h3").getBoundingClientRect();
            const covers = [...document.querySelectorAll("body *")]
              .filter((e) => ["sticky", "fixed"].includes(getComputedStyle(e).position))
              .map((e) => e.getBoundingClientRect())
              // At the top of the viewport and over the heading's columns (not the fixtures rail beside it on desktop).
              .filter((r) => r.height > 0 && r.top < innerHeight / 3 && r.bottom > 0 && r.left < h3.right && r.right > h3.left);
            return { top: h3.top, bottom: Math.max(0, ...covers.map((r) => r.bottom)) };
          });
          // Settled: the same place two frames apart.
          await w.waitForFunction(() => new Promise((done) => { const a = scrollY; requestAnimationFrame(() => requestAnimationFrame(() => done(scrollY === a && scrollY > 0))); }));
          const { top, bottom } = await clear();
          assert.ok(top >= bottom, `${locale} at ${width}px: the heading at ${top}px, under the sticky bar ending at ${bottom}px`);
          assert.ok(top <= bottom + 40, `${locale} at ${width}px: the heading at ${top}px, right under the bar (${bottom}px)`);
          await w.close();
        }
      }
      // The views and the actions on one row on desktop in every language (#193: the Spanish tabs' labels wrapped the bar
      // to two rows): "Por jornada" and "Campeones" in Spanish, the short rounds label below 1536px, snug padding, the
      // tabs without icons below 1280px. Rendered, with room to spare: a font a little wider than this browser's (the
      // review's measured the bar about 40px wider) must still fit, so at least 60px are left over here.
      for (const width of [1024, 1100, 1280, 1366]) {
        const d = await browser.newPage({ viewport: { width, height: 900 } });
        for (const slug of ["premier-league", "brasileirao", "la-liga"]) {
          for (const locale of ["en", "pt", "es"]) {
            await d.goto(`${BASE_URL}/${locale}/${slug}`);
            await d.getByTestId("actions").waitFor();
            const row = await d.evaluate(() => {
              const tabs = document.querySelector(".sim-tabs");
              const bar = document.querySelector(".sim-bar");
              const t = tabs.getBoundingClientRect(), a = document.querySelector(".sim-actions").getBoundingClientRect();
              // Share and Rest of season sit in the stadium header, outside the tabs' row.
              const inline = (el) => [...el.children].filter((c) => c.offsetParent !== null && getComputedStyle(c).position !== "absolute");
              const width = (el) => inline(el).reduce((sum, c) => sum + c.getBoundingClientRect().width, 0);
              const gaps = (el) => Math.max(0, inline(el).length - 1) * parseFloat(getComputedStyle(el).columnGap || "0");
              const pad = (el) => parseFloat(getComputedStyle(el).paddingLeft) + parseFloat(getComputedStyle(el).paddingRight);
              const used = width(tabs) + pad(tabs) + width(document.querySelector(".sim-actions")) + gaps(document.querySelector(".sim-actions")) + parseFloat(getComputedStyle(bar).columnGap);
              return { sameRow: Math.abs((t.top + t.height / 2) - (a.top + a.height / 2)) < 8 && a.height < 50, height: bar.getBoundingClientRect().height, clipped: tabs.scrollWidth - tabs.clientWidth, spare: Math.round(bar.clientWidth - pad(bar) - used) };
            });
            assert.ok(row.sameRow && row.height < 70, `${locale} ${slug} at ${width}px: the views and the actions on one row (bar ${row.height}px)`);
            assert.equal(row.clipped, 0, `${locale} ${slug} at ${width}px: every view in sight`);
            assert.ok(row.spare >= 60, `${locale} ${slug} at ${width}px: ${row.spare}px to spare`);
          }
        }
        if (width === 1366) {
          await d.goto(`${BASE_URL}/es/premier-league`);
          assert.equal((await d.getByTestId("past-winners-tab").innerText()).trim(), "Campeones");
          // A league page's views by the mockup's full labels from 1280px (issue #257), the short rounds label below.
          assert.equal((await d.locator("#tab-rounds").innerText()).trim(), "Por jornada");
          // The actions whole: icon and label.
          assert.notEqual(await d.locator(".round-play .sim-btn-primary svg").evaluate((el) => getComputedStyle(el).display), "none");
        }
        await d.close();
      }
      // The full rounds label from 1536px too.
      const wide = await browser.newPage({ viewport: { width: 1600, height: 900 } });
      await wide.goto(`${BASE_URL}/es/premier-league`);
      assert.equal((await wide.locator("#tab-rounds").innerText()).trim(), "Por jornada");
      await wide.close();
      // Phones keep the row of pills and the fixed actions.
      const pills = await browser.newPage({ viewport: { width: 360, height: 740 } });
      await pills.goto(`${BASE_URL}/es/premier-league`);
      assert.equal(await pills.getByTestId("actions").evaluate((a) => getComputedStyle(a).position), "fixed");
      assert.equal((await pills.locator("#tab-rounds").innerText()).trim(), "Jornadas");
      await pills.close();
      // Other leagues: a second division's promotion, the MLS Cup (its play-off) and the MLS play-offs.
      await p.goto(`${BASE_URL}/en/championship`);
      assert.match(await p.locator("#chances-promotion h3").textContent(), /^Championship .+ promotion odds$/);
      await p.goto(`${BASE_URL}/en/mls`);
      assert.match(await p.locator("#chances-title h3").textContent(), /^MLS Cup \d{4} odds$/);
      assert.match(await p.locator("#chances-title p").first().textContent(), /win the MLS Cup in/);
      assert.equal(await p.locator("#chances-playoffs").count(), 1);

      // A club's relegation page: the likeliest club to go down.
      await p.goto(`${BASE_URL}/en/premier-league#chances-relegation`);
      // (The race rows link the club's page now, issue #225; its chance pages are reached by address, from the club page.)
      const club = await p.locator("#chances-relegation").getByTestId("chance-row").first().locator("a").getAttribute("href");
      assert.match(club, /^\/en\/premier-league\/team\/[a-z0-9-]+$/);
      const clubPath = `${club}/chances/relegation`;
      await p.goto(`${BASE_URL}${clubPath}`);
      await p.getByTestId("club-chance-page").waitFor();
      assert.match(await p.locator("h1").innerText(), /^.+'s relegation chances: Premier League \d{4}/);
      assert.match(await p.getByTestId("club-chance-value").innerText(), /^(\d+|<1|>99)%$/);
      assert.match(await p.getByTestId("club-chance-lead").innerText(), / are \d+(st|nd|rd|th) in the Premier League table/);
      // The race around the club, the club marked; links to its page, the league's race, the simulator.
      assert.equal(await p.locator('[data-testid="club-chance-race"] [aria-current="true"]').count(), 1);
      assert.equal(await p.getByTestId("club-chance-club").getAttribute("href"), club);
      assert.equal(await p.getByTestId("club-chance-league").getAttribute("href"), "/en/premier-league#chances-relegation");
      assert.equal(await p.getByTestId("club-chance-simulate").getAttribute("href"), "/en/premier-league");
      assert.equal(await p.locator('[data-testid="club-chance-more"] a').first().getAttribute("href"), `${club}/chances/title`);
      assert.match((await jsonLd()).find((d) => d["@type"] === "FAQPage").mainEntity[0].name, /^Will .+ be relegated\?$/);
      // Out of search in every language; the page still works for visitors.
      const robots = async () => p.locator('meta[name="robots"]').getAttribute("content");
      assert.equal(await robots(), "noindex, follow");
      for (const locale of ["pt", "es"]) {
        assert.equal((await p.goto(`${BASE_URL}/${locale}${clubPath.slice(3)}`)).status(), 200);
        assert.equal(await robots(), "noindex, follow", locale);
      }
      // The club page links to its chance pages, and stays indexable.
      await p.goto(`${BASE_URL}${club}`);
      assert.equal(await noindex(), false, "the club page is indexable");
      assert.deepEqual(await p.locator('[data-testid="club-chance-links"] a').evaluateAll((a) => a.map((x) => x.getAttribute("href"))), [`${club}/chances/title`, `${club}/chances/relegation`]);
      // Not an outcome, not a club, not an outcome of the club's league: 404 (no redirect).
      for (const path of ["/en/premier-league/chances/europe", `${club}/chances/promotion`, "/en/premier-league/team/no-such-club/chances/title"]) {
        assert.equal((await p.request.get(`${BASE_URL}${path}`, { maxRedirects: 0 })).status(), 404, path);
      }
      // The sitemap: no chance page of any kind; the league pages and club pages are listed.
      const sitemap = await fullSitemap(BASE_URL);
      assert.doesNotMatch(sitemap, /\/chances(\/|<)/, "no chance page is listed");
      assert.ok(sitemap.includes(`footsimu.com${club}<`), "the club page is listed");
      for (const locale of ["en", "pt", "es"]) assert.ok(sitemap.includes(`footsimu.com/${locale}/premier-league<`), locale);
      await p.close();
      // Phones: the club chance page and the league page's races fit.
      const phone = await (await browser.newContext({ viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true })).newPage();
      await phone.goto(`${BASE_URL}${clubPath}`);
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 360, "no sideways scroll");
      await phone.goto(`${BASE_URL}/en/premier-league#chances-title`);
      await phone.locator('.sim[data-view="chances"]').waitFor();
      assert.ok(await phone.locator("#chances-title").isVisible());
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 360, "no sideways scroll");
      await phone.close();
    });

    await step("fan polls are readable without JavaScript in every language", async () => {
      const p = await browser.newPage({ javaScriptEnabled: false });
      for (const locale of ["en", "pt", "es"]) {
        const path = `/${locale}/polls`;
        const response = await p.goto(BASE_URL + path);
        assert.equal(response.status(), 200);
        assert.match(await p.title(), /2026\/27/);
        assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), "https://footsimu.com" + path);
        assert.equal(await p.locator('link[hreflang]').count(), 4);
        assert.equal(await p.locator('meta[property="og:image"]').count(), 1);
        assert.equal(await p.locator('meta[name="twitter:image"]').count(), 1);
        const data = (await p.locator('script[type="application/ld+json"]').allTextContents())
          .map(value => JSON.parse(value)).find(item => item["@type"] === "CollectionPage");
        const polls = data.mainEntity.itemListElement;
        assert.equal(await p.locator("[data-battle]").count(), 0);
        assert.equal(polls.length, 5);
        assert.equal(await p.locator(".fan-polls article:visible").count(), polls.length);
        assert.equal(new Set(polls.map(item => item.url)).size, polls.length);
        assert.ok(polls.some(item => new URL(item.url).hash === "#" + UNITED_POLL_ID));
        for (const item of polls) {
          const { pathname, hash } = new URL(item.url);
          assert.equal(pathname, path);
          const card = p.locator("article" + hash);
          assert.equal(await card.locator("h2").textContent(), item.name);
          if (hash === "#" + UNITED_POLL_ID) {
            assert.equal(await card.locator("button[data-choice]:visible").count(), 2);
          } else {
            assert.equal(await card.locator("input:visible").count(), 5);
          }
        }
        assert.equal(await p.locator('.fan-polls input[type="radio"]').count(), 78);
        for (const item of polls) {
          const id = new URL(item.url).hash.slice(1);
          const sharePath = `${path}/share/${id}`;
          const shared = await p.goto(BASE_URL + sharePath);
          assert.equal(shared.status(), 200);
          assert.equal(await p.locator(".fan-polls article").count(), 1);
          assert.equal(await p.locator(".fan-polls article h2").textContent(), item.name);
          assert.match(await p.locator('meta[name="robots"]').getAttribute("content"), /noindex/);
          assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), "https://footsimu.com" + path);
          const image = await p.locator('meta[property="og:image"]').getAttribute("content");
          assert.equal(new URL(image).pathname, sharePath + "/opengraph-image");
          assert.equal(await p.locator('meta[name="twitter:image"]').getAttribute("content"), image);
        }
      }
      await p.close();
    });

    const { battleWeek, CLUB_BATTLES } = await import("../src/config/battles.ts");
    const battleRound = () => ({ week: battleWeek(), deadline: Date.now() + 604800000 });
    async function mockHomeBattles(p, states = {}) {
      const round = battleRound();
      await p.route("**/api/polls?battles=1&clock=1", route => route.fulfill({ json: round }));
      await p.route("**/api/polls?battles=1", route => route.fulfill({ json: { ...round, states } }));
    }

    await step("weekly battles have separate localized pages and metadata without JavaScript", async () => {
      const p = await browser.newPage({ javaScriptEnabled: false });
      for (const locale of ["en", "pt", "es"]) {
        const path = `/${locale}/head-to-head`;
        const response = await p.goto(BASE_URL + path);
        assert.equal(response.status(), 200);
        assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), "https://footsimu.com" + path);
        assert.equal(await p.locator('link[hreflang]').count(), 4);
        assert.equal(await p.locator('meta[property="og:image"]').count(), 1);
        assert.equal(await p.locator('meta[name="twitter:image"]').count(), 1);
        const data = (await p.locator('script[type="application/ld+json"]').allTextContents())
          .map(value => JSON.parse(value)).find(item => item["@type"] === "CollectionPage");
        const urls = data.mainEntity.itemListElement.map(item => new URL(item.url));
        assert.ok(urls.every(url => url.pathname.startsWith(path + "/") && !url.hash));
        const ids = new Set(urls.map(url => url.pathname.slice(path.length + 1)));
        assert.equal(ids.size, urls.length);
        assert.ok(ids.has("ronaldinho-vs-ronaldo") && ids.has("el-clasico"));
        assert.ok(ids.has("beckenbauer-vs-matthaus"));
        assert.ok(ids.has("xavi-vs-iniesta"));
        assert.equal(await p.locator(".fan-polls").count(), 0);
        assert.equal(await p.locator(".stage.players").count(), 1);
        for (const id of ["xavi-vs-iniesta", "grenal"]) {
          const target = path + "/" + id;
          assert.equal((await p.goto(BASE_URL + target)).status(), 200);
          assert.equal(await p.locator(".stage").getAttribute("data-battle"), id);
          for (const tag of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]', 'meta[property="og:image:alt"]']) {
            assert.doesNotMatch(await p.locator(tag).getAttribute("content"), /%/);
          }
          assert.equal(await p.locator('meta[property="og:url"]').getAttribute("content"), "https://footsimu.com" + target);
          const image = target + "/opengraph-image";
          for (const tag of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
            assert.equal(new URL(await p.locator(tag).getAttribute("content")).pathname, image);
          }
          const card = await p.request.get(BASE_URL + image);
          assert.equal(card.status(), 200);
          assert.equal(card.headers()["content-type"], "image/jpeg");
        }
      }
      await p.close();
    });

    await step("weekly battles link both home features to their own sections and preserve old links", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 840 } });
      await mockHomeBattles(p);
      const weekly = p.getByTestId("home-battles-mode");
      const leagues = p.getByTestId("home-polls-mode");
      const bundesliga = "bundesliga-2026-27-best-fans";
      await p.route("**/api/polls?totals=1", route => route.fulfill({ json: { [bundesliga]: { total: 452 } } }));
      const players = p.getByRole("button", { name: /^Players\b/i, pressed: true });
      const clubs = p.getByRole("button", { name: /^Clubs\b/i, pressed: true });
      for (const section of ["players", "clubs"]) {
        await p.goto(BASE_URL + "/en", { waitUntil: "domcontentloaded", timeout: 90000 });
        await leagues.scrollIntoViewIfNeeded();
        await leagues.getByText("452 votes").waitFor();
        assert.equal(await leagues.getByRole("link", { name: /Bundesliga/ }).getAttribute("href"), "/en/polls#" + bundesliga);
        assert.equal(await leagues.locator('a[href*="/head-to-head"]').count(), 0);
        assert.equal(await weekly.locator('a[href*="/polls"]').count(), 0);
        const cta = weekly.getByTestId(`home-${section}-cta`);
        const id = await cta.getAttribute("data-rivalry");
        assert.ok(id);
        const path = "/en/head-to-head#" + section;
        assert.equal(await cta.getAttribute("href"), path);
        await cta.click();
        await p.waitForURL(BASE_URL + path);
        await (section === "players" ? players : clubs).waitFor();
        await p.locator(`.stage[data-battle="${id}"] .ribbon`).waitFor();
        assert.equal(await p.locator(".fan-polls").count(), 0);
      }
      await p.goto(BASE_URL + "/en/polls#head-to-head");
      await p.waitForURL(BASE_URL + "/en/head-to-head");
      await players.waitFor();
      await p.close();
    });

    await step("weekly battles open above the fold from Home and every club matchup fits on a phone", async () => {
      const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const states = Object.fromEntries(CLUB_BATTLES.map(({ id }) => [id, { total: 7 }]));
      await mockHomeBattles(p, states);
      await p.route("**/api/polls?totals=1", route => route.fulfill({ json: { "bundesliga-2026-27-best-fans": { total: 452 } } }));
      const checkLanding = async id => {
        // Check the actual viewport before any interaction can scroll the stage into view.
        const stage = p.locator(`.stage[data-battle="${id}"]`);
        await stage.waitFor();
        await p.evaluate(() => document.fonts.ready);
        const [header, title, battle, bar] = await Promise.all([
          p.locator(".masthead").boundingBox(), p.locator(".pagehead h1").boundingBox(),
          stage.boundingBox(), p.getByTestId("tab-bar").boundingBox(),
        ]);
        assert.ok(title.y >= header.y + header.height - 1, `${id} heading is visible below the sticky header`);
        assert.ok(battle.y >= title.y + title.height && battle.y + battle.height <= bar.y, `${id} opens in view above the bottom tabs`);
      };
      await p.goto(BASE_URL + "/en", { waitUntil: "domcontentloaded", timeout: 90000 });
      for (const section of ["players", "clubs"]) {
        if (section === "clubs") await p.goBack({ waitUntil: "domcontentloaded", timeout: 90000 });
        const polls = p.getByTestId("home-polls-mode");
        await polls.scrollIntoViewIfNeeded();
        await polls.getByText("452 votes").waitFor();
        const cta = p.getByTestId(`home-${section}-cta`);
        const id = await cta.getAttribute("data-rivalry");
        assert.ok(id);
        states[id] = { total: 7 };
        await cta.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
        assert.ok(await p.evaluate(() => scrollY > innerHeight / 2), "start well down Home");
        await cta.tap();
        await p.waitForURL(BASE_URL + "/en/head-to-head#" + section);
        await p.locator(`.stage[data-battle="${id}"] .totals`).waitFor();
        await checkLanding(id);
      }
      assert.equal(await p.locator(".more-head button").count(), 0);
      const cards = p.locator(".more .card[data-battle]");
      const boxes = await cards.evaluateAll(items => items.map(item => {
        const { left, right, top, bottom } = item.getBoundingClientRect();
        return { fits: left >= 0 && right <= innerWidth && right > left, top, bottom };
      }));
      assert.ok(boxes.length > 1 && boxes.every(box => box.fits), "all cards fit without sideways scrolling");
      assert.ok(boxes.at(-1).top >= boxes[0].bottom, "more battles continue below the first row");
      const last = cards.last();
      const id = await last.getAttribute("data-battle");
      await last.tap();
      await p.waitForURL(BASE_URL + "/en/head-to-head#" + id);
      await checkLanding(id);
      await p.close();
    });

    await step("weekly battles show Brazil player shirts, translated choices and shareable results", async () => {
      const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const { week, deadline } = battleRound();
      const id = "ronaldinho-vs-ronaldo";
      let state = { total: 0 };
      await p.route("**/api/polls?battles=1", async route => {
        const request = route.request();
        if (request.method() === "POST") {
          const { pollId, clubId, week: round } = request.postDataJSON();
          assert.equal(pollId, id);
          assert.equal(round, week);
          assert.ok([10, 9].includes(clubId));
          state = { total: 1, vote: clubId, counts: { [clubId]: 1 } };
        }
        await route.fulfill({ json: { week, deadline, states: { [id]: state } } });
      });
      await p.addInitScript(() => {
        Object.defineProperty(navigator, "share", { value: async ({ url }) => { window.sharedUrl = url; } });
      });
      await p.goto(BASE_URL + "/en/head-to-head#el-clasico");
      await p.getByRole("button", { name: /^Clubs\b/i, pressed: true }).waitFor();
      await p.getByRole("button", { name: /^Players\b/i }).tap();
      await p.getByRole("button", { name: /^Players\b/i, pressed: true }).waitFor();
      await p.goto(BASE_URL + "/en/head-to-head#" + id);
      const stage = p.locator(`.stage[data-battle="${id}"]`);
      await stage.locator(".totals").waitFor();
      assert.equal(await p.locator('.card[data-battle="el-clasico"]:visible').count(), 0);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      assert.equal(await stage.locator(".derby").textContent(), "Brazil");
      assert.equal(await stage.locator("h2").textContent(), "Who’s the bigger Brazil legend?");
      assert.equal(await stage.locator(".score").count(), 0);
      assert.ok(await stage.locator(".kits").evaluate(img => img.decode().then(() => img.currentSrc.endsWith("/battles/brazil-legends-phone.v1.avif"))));
      const clock = stage.getByRole("timer").filter({ hasText: /\d/ });
      await clock.waitFor();
      const secondsLeft = text => {
        const parts = text.match(/\d+/g)?.map(Number);
        assert.equal(parts?.length, 4, `expected days, hours, minutes and seconds in ${text}`);
        const [days, hours, mins, secs] = parts;
        return ((days * 24 + hours) * 60 + mins) * 60 + secs;
      };
      const initial = await clock.innerText();
      await p.waitForFunction(text => document.querySelector('.stage [role="timer"]').innerText !== text, initial, { timeout: 4000 });
      const beforeVote = secondsLeft(await clock.innerText());
      assert.ok(beforeVote < secondsLeft(initial), "the countdown ticks down");
      await stage.locator("h2").tap();
      await stage.getByRole("button", { name: "Vote for Ronaldinho", exact: true }).tap();
      await stage.locator(".lead").waitFor();
      assert.equal(state.vote, 10);
      const afterVote = secondsLeft(await clock.innerText());
      assert.ok(afterVote <= beforeVote, "voting does not restart the clock");
      assert.ok(Math.abs(afterVote - (deadline - Date.now()) / 1000) < 3, "the original deadline is retained");
      await stage.locator(".change").tap();
      await stage.getByRole("button", { name: "Vote for Ronaldo", exact: true }).tap();
      await stage.locator(".after .lime").tap();
      assert.equal(await stage.locator("a[download][href]").getAttribute("download"), `FootSimu-${id}.png`);
      assert.equal(state.vote, 9);
      await stage.locator("dialog button.change").tap();
      assert.equal(await p.evaluate(() => window.sharedUrl), `${BASE_URL}/en/head-to-head/${id}`);
      await p.setViewportSize({ width: 1280, height: 840 });
      await p.goto(BASE_URL + "/pt/head-to-head#" + id);
      await stage.locator(".lead").waitFor();
      assert.ok(await stage.locator(".kits").evaluate(img => img.decode().then(() => img.currentSrc.endsWith("/battles/brazil-legends.v1.avif"))));
      assert.equal(await stage.locator(".derby").textContent(), "Brasil");
      assert.equal(await stage.locator(".lead").textContent(), "Ronaldo lidera por 1 voto");
      assert.equal(await stage.locator(".totals").textContent(), "1 voto");
      await p.close();
    });

    for (const [nation, id, first, second, choice] of [
      ["Germany", "beckenbauer-vs-matthaus", "Franz Beckenbauer", "Lothar Matthäus", 2],
      ["Spain", "xavi-vs-iniesta", "Xavi", "Iniesta", 6],
    ]) {
      await step(`weekly battles let fans discover ${nation} from Brazil, vote and reopen their result`, async () => {
        const p = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
        const { week, deadline } = battleRound();
        const brazil = "ronaldinho-vs-ronaldo";
        const art = `/battles/${nation.toLowerCase()}-legends`;
        const states = { [brazil]: { total: 0 }, [id]: { total: 0 } };
        await p.route("**/api/polls?battles=1", async route => {
          if (route.request().method() === "POST") {
            assert.deepEqual(route.request().postDataJSON(), { pollId: id, clubId: choice, week });
            states[id] = { total: 1, vote: choice, counts: { [choice]: 1 } };
          }
          await route.fulfill({ json: { week, deadline, states } });
        });
        // Start on a known ballot regardless of which player battle is featured.
        const path = BASE_URL + "/en/head-to-head#";
        await p.goto(path + brazil);
        const brazilStage = p.locator(`.stage[data-battle="${brazil}"]`);
        await brazilStage.locator(".totals").waitFor();
        await p.evaluate(() => document.fonts.ready);
        const ballotHeight = (await brazilStage.boundingBox()).height;
        const card = p.locator(`.more .card[data-battle="${id}"]`);
        assert.equal(await card.locator(".poster").getAttribute("src"), "/photos" + art + "-small.v1.webp");
        await card.tap();
        await p.waitForURL(path + id);
        const stage = p.locator(`.stage[data-battle="${id}"]`);
        await stage.locator(".totals").waitFor();
        assert.equal(await stage.locator(".derby").textContent(), nation);
        assert.equal((await stage.boundingBox()).height, ballotHeight, nation + " should match Brazil's ballot height");
        assert.ok(await stage.locator(".kits").evaluate((img, file) => img.decode().then(() => img.currentSrc.endsWith(file)), art + "-phone.v1.avif"));
        assert.equal(await stage.locator(".score").count(), 0);
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
        await stage.getByRole("button", { name: "Vote for " + first, exact: true }).waitFor();
        await stage.getByRole("button", { name: "Vote for " + second, exact: true }).tap();
        await stage.locator(".lead").waitFor();
        await p.reload();
        assert.ok((await stage.locator(".lead").textContent()).includes(second));
        await stage.locator(".after .lime").tap();
        assert.equal(await stage.locator("a[download][href]").getAttribute("download"), `FootSimu-${id}.png`);
        await stage.locator("dialog button.change").waitFor();
        await p.close();
      });
    }

    await step("weekly battles hide scores, allow changes and share a personalized card", async () => {
      const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const { week, deadline } = battleRound();
      let state = { total: 1 };
      await p.route("**/api/polls?battles=1", async route => {
        const request = route.request();
        if (request.method() === "POST") {
          const body = request.postDataJSON();
          assert.equal(body.week, week);
          assert.equal(body.pollId, "grenal");
          state = { total: 2, vote: body.clubId, counts: { 6273: Number(body.clubId === 6273), 1936: 1 + Number(body.clubId === 1936) } };
        }
        await route.fulfill({ json: { week, deadline, states: { grenal: state } } });
      });
      await p.goto(BASE_URL + "/pt/polls#grenal");
      await p.waitForURL(BASE_URL + "/pt/head-to-head#grenal");
      const stage = p.locator('.stage[data-battle="grenal"]');
      await stage.waitFor();
      assert.equal(await stage.locator(".score").count(), 0);
      await stage.locator("button.team").first().tap();
      await stage.locator(".lead").waitFor();
      assert.equal(await stage.locator(".lead").textContent(), "Tudo empatado!");
      await stage.locator(".change").tap();
      await stage.locator("button.team").last().tap();
      await stage.locator(".after .lime").tap();
      await stage.locator("a[download][href]").waitFor();
      await stage.locator("dialog .close").tap();
      await p.reload();
      await stage.locator(".score").first().waitFor();
      assert.match(await stage.locator(".lead").textContent(), /Internacional/);
      await p.close();
    });

    await step("fan polls link United from home, switch Premier League questions and save both Yes and No", async () => {
      const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const fans = "premier-league-2026-27-best-fans";
      const path = BASE_URL + "/en/polls#";
      const votes = [];
      let state = { total: 3 };
      await p.route("**/api/polls?totals=1", route => route.fulfill({ json: { [UNITED_POLL_ID]: { total: state.total }, [fans]: { total: 11 } } }));
      await p.route("**/api/polls", async route => {
        const request = route.request();
        if (request.method() === "POST") {
          const { pollId, clubId } = request.postDataJSON();
          assert.equal(pollId, UNITED_POLL_ID);
          votes.push(clubId);
          state = { total: 4, vote: clubId, counts: { 1: 2 + Number(clubId === 1), 2: 1 + Number(clubId === 2) } };
        }
        await route.fulfill({ json: { [UNITED_POLL_ID]: state, [fans]: { total: 11 } } });
      });
      await p.goto(BASE_URL + "/en", { waitUntil: "domcontentloaded", timeout: 90000 });
      const home = p.getByTestId("home-polls-mode");
      await home.scrollIntoViewIfNeeded();
      await home.locator(`a[href$="#${fans}"]`).getByText("11 votes").waitFor();
      await home.locator(`a[href$="#${UNITED_POLL_ID}"]`).tap();
      await p.waitForURL(path + UNITED_POLL_ID);
      const ballot = p.locator("#" + UNITED_POLL_ID);
      const questions = p.locator(".poll-questions");
      const yes = ballot.locator('button[data-choice="yes"]:enabled');
      await yes.waitFor();
      assert.equal(await p.locator(".poll-menu").getByRole("button").count(), 4);
      assert.equal(await ballot.locator("h2").textContent(), "Will Manchester United be relegated?");
      await questions.getByRole("button", { name: /best fans/i }).tap();
      await p.waitForURL(path + fans);
      assert.equal(await p.locator("#" + fans).getByRole("radio").count(), 20);
      assert.equal(await ballot.isVisible(), false);
      await questions.getByRole("button", { name: /relegation/i }).tap();
      await p.waitForURL(path + UNITED_POLL_ID);
      assert.doesNotMatch(await ballot.innerText(), /%/);
      const results = p.locator(`#${UNITED_POLL_ID}[data-results="true"]`);
      await yes.tap();
      await results.waitFor();
      assert.deepEqual(votes, [1]);
      assert.match(await results.innerText(), /75%/);
      assert.match(await results.innerText(), /25%/);
      await results.locator(".poll-change").tap();
      await ballot.locator('button[data-choice="no"]').tap();
      await results.waitFor();
      assert.deepEqual(votes, [1, 2]);
      assert.match(await results.innerText(), /50%/);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      await p.reload();
      await results.waitFor();
      assert.match(await results.innerText(), /50%/);
      assert.deepEqual(votes, [1, 2]);
      await p.close();
    });

    await step("fan polls let a voter find a club, vote, change their pick and see it after reload", async () => {
      const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const id = "premier-league-2026-27-best-fans";
      let state = { total: 0 };
      await p.route("**/api/polls", async route => {
        if (route.request().method() === "POST") {
          const { clubId, pollId } = route.request().postDataJSON();
          assert.equal(pollId, id);
          state = { total: 1, vote: clubId, counts: { [clubId]: 1 } };
        }
        await route.fulfill({ json: { [id]: state } });
      });
      await p.goto(`${BASE_URL}/en/polls#${id}`);
      const ballot = p.locator("#" + id);
      const search = ballot.getByRole("searchbox");
      const mine = ballot.locator('[data-mine="true"]');
      for (const name of ["Brighton", "Arsenal"]) {
        if (state.vote) await ballot.locator(".poll-change").tap();
        await search.fill(name);
        await ballot.getByRole("radio", { name }).check();
        await ballot.locator(".poll-submit").tap();
        await mine.waitFor();
        assert.ok((await mine.innerText()).includes(name));
        assert.equal(await search.inputValue(), "");
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      }
      await p.reload();
      await mine.waitFor();
      assert.match(await mine.innerText(), /Arsenal/);
      await p.close();
    });

    await step("daily quiz: six questions, right or wrong at once, the score, kept for the day, once a day whatever the language, the same set on a reload, nav, home, sitemap", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en`);
      assert.equal(await p.getByTestId("nav-quiz").getAttribute("href"), "/en/quiz");
      assert.equal(await p.getByTestId("home-quiz-cta").getAttribute("href"), "/en/quiz");
      await p.getByTestId("home-quiz-cta").click();
      await p.waitForURL(/\/en\/quiz$/);
      const quiz = p.getByTestId("quiz");
      assert.equal(await quiz.getAttribute("data-date"), new Date().toISOString().slice(0, 10), "today's set (UTC)");
      // The title arrives with the client-side navigation's metadata, and the previous page's alternates go a moment
      // after it (Next swaps them one by one): wait for the head to hold the quiz page's alone.
      await p.waitForFunction(() => /quiz/i.test(document.title) && document.querySelectorAll('link[rel="alternate"][hreflang="pt"]').length === 1);
      assert.equal(await p.locator('link[rel="alternate"][hreflang="pt"]').getAttribute("href"), "https://footsimu.com/pt/quiz");
      assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), "https://footsimu.com/en/quiz");
      const question = p.getByTestId("quiz-question");
      await question.waitFor();
      assert.match(await question.innerText(), /Question 1 of 6/);
      // The first prompt and options, to compare after a reload.
      const firstSet = async () => [await question.locator("h2").innerText(), ...(await question.getByTestId("quiz-option").allInnerTexts())];
      const first = await firstSet();
      const prompts = [];
      for (let i = 0; i < 6; i++) {
        assert.equal(await question.getAttribute("data-index"), String(i));
        prompts.push(await question.locator("h2").innerText());
        const options = question.getByTestId("quiz-option");
        const count = await options.count();
        assert.ok(count === 2 || count === 4, `two or four options (${count})`);
        assert.equal(await p.getByTestId("quiz-feedback").count(), 0, "no answer shown before choosing");
        await options.nth(i % count).click();
        const feedback = p.getByTestId("quiz-feedback");
        await feedback.waitFor();
        assert.match(await feedback.innerText(), /^(Right!|Not quite\.)/);
        // Every option is locked and shows its detail (place and points, or the chance).
        for (let o = 0; o < count; o++) {
          assert.equal(await options.nth(o).isDisabled(), true);
          assert.match(await options.nth(o).innerText(), /\d/);
        }
        await p.getByTestId("quiz-next").click();
      }
      assert.equal(new Set(prompts).size, 6, "six different questions");
      const score = p.getByTestId("quiz-score");
      await score.waitFor();
      assert.match(await score.innerText(), /[0-6] of 6/);
      assert.equal(await score.getByRole("link").getAttribute("href"), "/en");
      const answers = p.locator(".quiz-card details");
      assert.equal(await answers.count(), 6, "every finished answer can be reviewed");
      await answers.first().locator("summary").click();
      const review = answers.first().locator(".quiz-review");
      assert.ok(await review.isVisible());
      assert.ok((await review.locator("strong").first().innerText()).length > 0);
      // Kept for the day: a reload shows the score again.
      await p.reload();
      await score.waitFor();
      const played = (await score.innerText()).match(/(\d) of 6/)[1];
      // One quiz a day, whatever the language: the other languages show the same score, not their own set.
      for (const [locale, language] of [["pt", "inglês"], ["es", "inglés"]]) {
        await p.goto(`${BASE_URL}/${locale}/quiz`);
        await p.getByTestId("quiz-played-elsewhere").waitFor();
        assert.match(await p.getByTestId("quiz-played-elsewhere").innerText(), new RegExp(language));
        assert.equal(await p.getByTestId("quiz-question").count(), 0, `${locale}: no questions once played`);
        assert.match(await score.innerText(), new RegExp(`${played} de 6`), `${locale}: the same score`);
      }
      await p.goto(`${BASE_URL}/en/quiz`);
      await score.waitFor();
      // The same set for everyone: a fresh browser gets the same first question.
      await p.evaluate(() => localStorage.clear());
      await p.reload();
      await question.waitFor();
      assert.deepEqual(await firstSet(), first);
      await p.close();
      for (const [locale, title, label] of [
        ["pt", "O quiz de futebol de hoje", "Pergunta 1 de 6"],
        ["es", "El quiz de fútbol de hoy", "Pregunta 1 de 6"],
      ]) {
        const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
        await phone.goto(`${BASE_URL}/${locale}/quiz`);
        assert.equal(await phone.locator("h1").innerText(), title);
        assert.match(await phone.getByTestId("quiz-question").innerText(), new RegExp(label));
        await phone.getByTestId("quiz-option").first().tap();
        await phone.getByTestId("quiz-feedback").waitFor();
        assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${locale}: no horizontal scroll`);
        // Started here: another language sends the visitor back to finish it, rather than starting its own set.
        const other = locale === "pt" ? "es" : "pt";
        await phone.goto(`${BASE_URL}/${other}/quiz`);
        const elsewhere = phone.getByTestId("quiz-elsewhere");
        await elsewhere.waitFor();
        assert.equal(await elsewhere.getAttribute("data-locale"), locale);
        assert.equal(await elsewhere.getByRole("link").getAttribute("href"), `/${locale}/quiz`);
        assert.equal(await phone.getByTestId("quiz-question").count(), 0, `${other}: no questions once started in ${locale}`);
        assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${other}: no horizontal scroll`);
        await elsewhere.getByRole("link").tap();
        await phone.waitForURL(new RegExp(`/${locale}/quiz$`));
        // Back where they got to: the second question.
        await phone.locator('[data-testid="quiz-question"][data-index="1"]').waitFor();
        await phone.close();
      }
      const sitemap = await fullSitemap(BASE_URL);
      for (const locale of ["en", "pt", "es"]) assert.match(sitemap, new RegExp(`footsimu\\.com/${locale}/quiz<`));
    });

    await step("ad slots: none by default (no box, no <ins>, no AdSense script); with the flag (E2E_ADS=1 build), a box at its ad's size that an ad fills without moving the page", async () => {
      // The default build (the site as it is during the AdSense review) has no slots. A build with
      // NEXT_PUBLIC_ADS_SLOTS=1 (and the debug flag) is checked with E2E_ADS=1.
      const flagged = process.env.E2E_ADS === "1";
      const sitemap = await fullSitemap(BASE_URL);
      const club = sitemap.match(/https:\/\/footsimu\.com(\/en\/premier-league\/team\/[a-z0-9-]+)</)[1];
      for (const [width, height, phone] of [[1280, 900, false], [390, 844, true]]) {
        const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
        const p = await ctx.newPage();
        for (const path of ["/en/premier-league", club]) {
          await p.goto(`${BASE_URL}${path}`);
          if (!flagged) {
            assert.equal(await p.locator('[data-testid="ad-slot"]').count(), 0, `${path}: no slot`);
            assert.equal(await p.locator("ins.adsbygoogle").count(), 0, `${path}: no ad unit`);
            assert.equal(await p.locator('script[src*="adsbygoogle"]').count(), 0, `${path}: no AdSense script without a publisher id`);
            continue;
          }
          const slot = p.getByTestId("ad-slot");
          assert.equal(await slot.count(), 1, `${path}: one slot`);
          await slot.scrollIntoViewIfNeeded();
          const box = await p.getByTestId("ad-box").boundingBox();
          // The ad's own size: a medium rectangle on phones, a leaderboard from 768px up.
          assert.deepEqual([Math.round(box.width), Math.round(box.height)], phone ? [300, 250] : [728, 90], path);
          // An ad of that size in its unit (or its box): nothing below it moves, nothing scrolls sideways.
          const below = () => p.evaluate(() => { const next = document.querySelector('[data-testid="ad-slot"]').nextElementSibling; return next ? Math.round(next.getBoundingClientRect().top + window.scrollY) : null; });
          const before = await below();
          await p.evaluate(([w, h]) => {
            const into = document.querySelector('[data-testid="ad-unit"]') ?? document.querySelector('[data-testid="ad-box"]');
            const creative = document.createElement("div");
            creative.style.width = `${w}px`;
            creative.style.height = `${h}px`;
            into.appendChild(creative);
          }, phone ? [300, 250] : [728, 90]);
          assert.equal(await below(), before, `${path}: no layout shift when the ad fills`);
          assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path}: no sideways scroll`);
        }
        await ctx.close();
      }
    });

    await step("My World's weight (issue #179): no history or start data in the page; the start data read once in the browser, the history only with Past Winners", async () => {
      for (const locale of ["en", "pt", "es"]) {
        const html = await (await fetch(`${BASE_URL}/${locale}/my-world`)).text();
        assert.ok(Buffer.byteLength(html) <= 200_000, `${locale}: ${Buffer.byteLength(html)} bytes`);
        assert.doesNotMatch(html, /\\"champion\\":\{|"champion":\{/, `${locale}: no Past Winners in the page`);
        assert.doesNotMatch(html, /\\"leagues\\":\[\{\\"code\\"|"leagues":\[\{"code"/, `${locale}: no start pack in the page`);
        assert.match(html, /\/data\/my-world\/winners\.json\?v=[0-9a-f]{12}/, `${locale}: the history's hashed address`);
      }
      // Static files, served as such: the history kept for good (its address changes with it), the start data shared.
      const winners = await fetch(`${BASE_URL}/data/my-world/winners.json?v=check`);
      assert.equal(winners.status, 200);
      assert.match(winners.headers.get("cache-control") ?? "", /immutable/);
      assert.ok(Object.keys(await winners.json()).includes("PL"));
      const start = await fetch(`${BASE_URL}/data/my-world/start.json`);
      assert.equal(start.status, 200);
      assert.ok(Array.isArray((await start.json()).leagues));
      // In the browser: the start data once, before the set-up; the history only when Past Winners opens.
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const asked = [];
      p.on("request", (r) => {
        const path = new URL(r.url()).pathname;
        if (path.startsWith("/data/my-world/")) asked.push(path);
      });
      await p.goto(`${BASE_URL}/en/my-world`);
      await p.getByTestId("world-hero-intro").waitFor();
      await p.getByTestId("world-setup").waitFor();
      assert.deepEqual(asked, ["/data/my-world/start.json"]);
      await p.close();
    });

    await step("My World: from the home page and the menu (in the sitemap, indexed), set up a world, every league and cup played by its own buttons, the games left in each, End season (promotion and relegation, the cup winners, the review), Start next season, saved on reload, past seasons' tables, results and cups in the season picker, a new world; EN/PT/ES on phones and desktops", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      // Entry points: the home page (the game mode's card) and the menu; in the sitemap, and indexed.
      await p.goto(`${BASE_URL}/en`);
      assert.ok((await p.getByTestId("nav-my-world").boundingBox()).y < 900, "on the first screen");
      const card = p.getByTestId("home-my-world-cta");
      assert.equal(await card.getAttribute("href"), "/en/my-world");
      assert.equal(await p.getByTestId("nav-my-world").getAttribute("href"), "/en/my-world");
      const sitemap = await fullSitemap(BASE_URL);
      for (const locale of ["en", "pt", "es"]) assert.match(sitemap, new RegExp(`footsimu\\.com/${locale}/my-world<`));
      await card.click();
      await p.waitForURL(/\/en\/my-world$/);
      await p.getByTestId("world-setup").waitFor();
      assert.doesNotMatch(await p.locator('meta[name="robots"]').getAttribute("content"), /noindex/);
      assert.equal(await p.locator("h1").innerText(), "My World");
      assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), "https://footsimu.com/en/my-world");
      assert.equal(await p.locator('link[rel="alternate"][hreflang="pt"]').getAttribute("href"), "https://footsimu.com/pt/my-world");
      // Set up: the countries (one card each, every one picked is played: England, Spain), League Two, a club, create.
      const countryCards = p.getByTestId("world-country");
      assert.deepEqual(await countryCards.evaluateAll((els) => els.map((e) => [e.dataset.country, e.dataset.picked, e.disabled])), [["ENG", "false", false], ["ESP", "false", false], ["GER", "false", false], ["ITA", "false", false], ["BRA", "false", false], ["ARG", "false", false]]);
      assert.deepEqual(await countryCards.evaluateAll((els) => els.map((e) => e.innerText.split("\n")[0])), ["England", "Spain", "Germany", "Italy", "Brazil", "Argentina"]);
      // Each card: the name first, then what the country brings, counted from the config (desktop: its leagues, cups and the league below).
      const england = await p.locator('[data-testid="world-country"][data-country="ENG"]').innerText();
      for (const text of ["4 leagues", "2 cups", "92 clubs", "Relegated to: National League"]) assert.ok(england.includes(text), `England: ${text}`);
      const spain = await p.locator('[data-testid="world-country"][data-country="ESP"]').innerText();
      for (const text of ["2 leagues", "1 cup", "42 clubs"]) assert.ok(spain.includes(text), `Spain: ${text}`);
      assert.equal((await countryCards.evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))])).length, 1, "country cards the same height");
      assert.equal(await p.getByTestId("world-league").count(), 0, "no leagues until a country is picked");
      assert.ok(await p.getByTestId("world-next").isDisabled());
      // "Your world" beside the steps: stuck in view while scrolling, filled in as the picks are made; Create waits for a club.
      const panel = p.getByTestId("world-panel");
      assert.equal(await panel.evaluate((e) => getComputedStyle(e).position), "sticky");
      const panelText = async () => (await panel.innerText()).replace(/\s+/g, " ");
      assert.match(await panelText(), /Countries None yet .*Your club Not picked/);
      assert.equal(await p.getByTestId("world-create").count(), 0, "Only the last step can create a world");
      // (The set-up's lists scroll in their cards, so the set-up is short: scrolled a little, the panel sticks below the header.)
      await p.evaluate(() => window.scrollBy(0, 250));
      const stuck = await panel.boundingBox();
      assert.ok(stuck.y >= 0 && stuck.y < 900, `the panel stays in view (${stuck.y})`);
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.locator('[data-testid="world-country"][data-country="ENG"]').click();
      await p.locator('[data-testid="world-country"][data-country="ESP"]').click();
      assert.match(await panelText(), /6 leagues · 3 cups/);
      await p.locator('[data-testid="world-country"][data-country="ESP"]').click();
      await p.locator('[data-testid="world-country"][data-country="ENG"]').click();
      await p.locator('[data-testid="world-country"][data-country="ESP"]').click();
      await p.getByTestId("world-next").click();
      assert.deepEqual(await p.getByTestId("world-league").evaluateAll((els) => els.map((e) => e.dataset.league)), ["PD", "SD"], "Spain alone: its two leagues");
      await p.getByTestId("world-back").click();
      await p.locator('[data-testid="world-country"][data-country="ENG"]').click();
      await p.getByTestId("world-next").click();
      assert.deepEqual(await p.getByTestId("world-league").evaluateAll((els) => els.map((e) => e.dataset.league)), ["PL", "ELC", "EL1", "EL2", "PD", "SD"], "both: every league, England's first");
      await p.getByTestId("world-back").click();
      await p.locator('[data-testid="world-country"][data-country="ESP"]').click();
      assert.deepEqual(await countryCards.evaluateAll((els) => els.map((e) => e.dataset.picked)), ["true", "false", "false", "false", "false", "false"], "Spain unpicked again");
      await p.getByTestId("world-next").click();
      assert.equal(await p.getByTestId("world-league").count(), 4);
      await p.locator('[data-testid="world-league"][data-league="EL2"]').click();
      const clubs = p.getByTestId("world-club");
      assert.equal(await clubs.count(), 24);
      const name = (await clubs.nth(4).innerText()).trim();
      assert.ok(await p.getByTestId("world-create").isDisabled(), "no club yet");
      await clubs.nth(4).click();
      assert.match(await p.getByTestId("world-summary").innerText(), /Your world plays England\.$/);
      await p.getByTestId("world-back").click();
      assert.equal(await p.locator('[data-testid="world-league"][aria-pressed=true]').getAttribute("data-league"), "EL2");
      await p.locator('[data-testid="world-league"][data-league="EL2"]').click();
      assert.equal(await clubs.nth(4).getAttribute("aria-pressed"), "true");
      const filled = await panelText();
      assert.match(filled, /Countries England /);
      assert.match(filled, /Leagues and cups 4 leagues · 2 cups /);
      assert.ok(filled.includes(`Your club ${name} (League Two)`), filled);
      assert.match(filled, /First season \d{4}\/\d{2} /);
      await p.getByTestId("world-create").click();
      const world = p.getByTestId("world");
      await world.waitFor();
      // The world's country picker lists its countries (England alone here), each with its games left.
      assert.deepEqual((await p.getByTestId("world-season-country").locator("option").allInnerTexts()).map((o) => o.replace(/ \([\d,]+ left\)$/, "")), ["England"]);
      assert.equal((await p.getByTestId("world-my-club").innerText()).trim(), name);
      const year = Number(await world.getAttribute("data-year"));
      const label = (y) => `${y}/${String((y + 1) % 100).padStart(2, "0")}`;
      assert.equal((await p.getByTestId("world-season-tag").innerText()).trim(), `Season ${label(year)}`);
      assert.ok((await p.getByTestId("world-season").innerText()).startsWith("League Two"));
      // Play from the club card. A typed score and the rest of the matchday undo together.
      const leftTotal = async () => Number(await p.getByTestId("world-left-total").getAttribute("data-left"));
      const original = await leftTotal();
      const centre = p.getByTestId("world-centre");
      await centre.getByTestId("world-centre-custom").click();
      await centre.locator('input[name="home"]').fill("4");
      await centre.locator('input[name="away"]').fill("2");
      await centre.getByTestId("world-centre-apply").click();
      assert.deepEqual(await centre.getByTestId("world-centre-score").locator("b").allTextContents(), ["4", "2"]);
      assert.ok(await leftTotal() < original);
      await centre.getByTestId("world-centre-undo").click();
      assert.equal(await leftTotal(), original);
      await centre.getByTestId("world-centre-play").click();
      await centre.getByTestId("world-centre-next").click();
      assert.ok(await centre.getByTestId("world-centre-play").isVisible());
      await centre.getByTestId("world-centre-undo").click();
      assert.equal(await leftTotal(), original);
      // Fast-forward requires confirmation. Only finishing the season makes it permanent.
      await p.getByTestId("world-fast-forward").click();
      await p.getByTestId("world-all-cancel").click();
      assert.equal(await leftTotal(), original);
      await p.getByTestId("world-fast-forward").click();
      await p.getByTestId("world-all-confirm").click();
      await p.getByTestId("world-end-season").waitFor();
      assert.equal(await leftTotal(), 0);
      await p.getByTestId("world-all-undo").click();
      assert.equal(await leftTotal(), original);
      // The season in progress: the club's own league first (the real table so far), every league a tab away.
      const rows = p.locator('[data-testid="world-table"] [data-testid="world-row"]');
      assert.equal(await rows.count(), 24);
      assert.equal(await p.locator('[data-testid="world-table"] [aria-current="true"]').count(), 1);
      await p.locator('[data-testid="world-tabs"] [data-league="PL"]').click();
      assert.equal(await rows.count(), 20);
      // League and cup controls still act independently of the club matchday.
      const left = async () => Object.fromEntries(await p.getByTestId("world-left").evaluateAll((els) => els.map((e) => [e.dataset.league, Number(e.dataset.left)])));
      const selected = p.locator('[data-testid="world-tabs"] [aria-selected="true"]');
      await selected.press("ArrowRight");
      assert.equal(await selected.getAttribute("data-league"), "ELC");
      await selected.press("ArrowLeft");
      assert.equal(await selected.getAttribute("data-league"), "PL");
      const before = await left();
      const tableCard = p.getByTestId("standings-card");
      assert.equal((await tableCard.boundingBox()).height, (await p.getByTestId("world-fixtures").boundingBox()).height);
      await tableCard.getByTestId("zone-filter").getByRole("button").last().click();
      assert.equal(await rows.count(), 6);
      await tableCard.getByTestId("zone-filter").getByRole("button").first().click();
      await tableCard.getByTestId("club-filter").fill("no such club");
      assert.equal(await rows.count(), 0);
      await tableCard.getByTestId("club-filter").clear();
      assert.equal(await rows.count(), 20);
      assert.deepEqual(Object.keys(before), ["PL", "ELC", "EL1", "EL2", "FAC", "EFC"], "the four leagues and the two cups, part of the same season");
      assert.ok(Object.values(before).every((n) => n > 0));
      assert.deepEqual([before.FAC, before.EFC], [123, 93], "the FA Cup's 123 games (40 first-round ties to the final), the EFL Cup's 93 (two-legged semi-finals)");
      // The cups' tabs beside the leagues': the FA Cup's first round, its clubs tagged by division (non-league sides "NL"), every game with a dice; no "simulated draw" wording for the world's own draw.
      assert.deepEqual(await p.locator('[data-testid="world-tabs"] [role="tab"]').allInnerTexts(), ["Premier League", "Championship", "League One", "League Two", "FA Cup", "EFL Cup"]);
      await p.locator('[data-testid="world-tabs"] [data-league="FAC"]').click();
      const cup = p.getByTestId("world-cup");
      await cup.waitFor();
      assert.equal(await cup.getAttribute("data-cup"), "FAC");
      assert.equal(await p.getByTestId("world-table").count(), 0);
      assert.equal(await cup.getByTestId("cup-tie").count(), 40, "the first round's ties");
      assert.ok((await cup.getByTestId("cup-tie").first().innerText()).includes("NL") || (await cup.innerText()).includes("NL"), "non-league sides tagged");
      assert.equal(await cup.getByTestId("simulated-draw-note").count(), 0);
      assert.doesNotMatch(await p.getByTestId("round-bar").innerText(), /Simulated draw/);
      assert.match(await p.getByTestId("round-bar").innerText(), /First Round[\s\S]*0\/40[\s\S]*Second Round[\s\S]*Draw pending/);
      assert.equal(await cup.getByTestId("kickoff").count(), 0, "no kick-off dates: the world's own calendar");
      assert.equal(await p.getByTestId("world-season-select").count(), 1, "the season picker, beside the cup's buttons");
      // Simulate round: the first round decided, the second round drawn and shown; the count down.
      await p.getByTestId("world-simulate-round").click();
      await p.locator('[data-testid="cup-tie"][data-round="1"]').first().waitFor();
      assert.equal(await cup.getByTestId("cup-tie").count(), 20, "the second round, just drawn");
      assert.equal((await left()).FAC, 123 - 40);
      await p.getByTestId("world-undo").click();
      assert.equal((await left()).FAC, 123);
      await p.locator('[data-testid="world-tabs"] [data-league="PL"]').click();
      assert.equal(await p.getByTestId("world-end-season").count(), 0);
      // The season picker: only this season so far.
      const picker = p.getByTestId("world-season-select");
      assert.deepEqual(await picker.locator("option").allInnerTexts(), [`${label(year)} (this season)`]);
      // One league played out: none left there, but not every league yet.
      await p.getByTestId("world-simulate-rest").click();
      assert.equal((await left()).PL, 0);
      assert.equal(await p.getByTestId("world-end-season").count(), 0, "not until every league is played");
      /** Every league played out by its own "Simulate rest of season", every cup by its "Simulate to the final". */
      const playOut = async () => {
        for (const code of ["PL", "ELC", "EL1", "EL2", "FAC", "EFC"]) {
          await p.locator(`[data-testid="world-tabs"] [data-league="${code}"]`).click();
          if ((await left())[code] > 0) await p.getByTestId("world-simulate-rest").click();
          await p.locator(`[data-testid="world-left"][data-league="${code}"][data-left="0"]`).waitFor();
        }
      };
      await playOut();
      // End season: promotion and relegation, and the season's review; the next season's tables and fixtures wait for it to start.
      assert.equal((await p.getByTestId("world-end-season").innerText()).trim(), "Finish season & review");
      await p.getByTestId("world-end-season").click();
      const review = p.getByTestId("world-review");
      await review.waitFor();
      // The review: a modal over the season just finished (its tables a "Keep viewing tables" away); no games left to count.
      assert.ok(await p.locator("dialog[open]").getByTestId("world-review").isVisible());
      assert.equal(await p.getByTestId("world-left-card").count(), 0);
      await p.getByTestId("world-review-bar").waitFor({ state: "attached" });
      assert.equal(Number(await world.getAttribute("data-year")), year + 1);
      assert.ok((await p.getByTestId("world-review-headline").innerText()).includes(name));
      // The season as a result card to share (issue #180): its link holds the result; the card and its page come from it alone.
      const resultShare = p.getByTestId("world-result-share");
      await resultShare.locator('[data-testid="share-button"]:visible').click();
      const cardImage = await resultShare.getByTestId("share-download").getAttribute("href");
      assert.match(cardImage, /^\/en\/my-world\/card\/[A-Za-z0-9_-]+\/opengraph-image$/);
      const cardPage = cardImage.replace(/\/opengraph-image$/, "");
      const png = await p.request.get(`${BASE_URL}${cardImage}`);
      assert.equal(png.status(), 200);
      assert.equal(png.headers()["content-type"], "image/png");
      assert.match(png.headers()["cache-control"], /s-maxage=31536000/, "a card that can't change: kept a year");
      // The country's season summary, 1200×630 (the PNG's header: signature, then IHDR's width and height).
      const bytes = await png.body();
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1200, 630]);
      const shared = await browser.newPage();
      await shared.goto(`${BASE_URL}${cardPage}`);
      // The page says the club's place as the card does ("12th in League Two"); the review's own headline keeps the whole story.
      assert.match((await shared.getByTestId("world-card-headline").innerText()).trim(), /^\d+(st|nd|rd|th) in League Two$/);
      assert.equal(await shared.locator('meta[name="robots"]').getAttribute("content"), "noindex, follow");
      assert.match(await shared.locator('meta[property="og:image"]').getAttribute("content"), /\/en\/my-world\/card\/[A-Za-z0-9_-]+\/opengraph-image/);
      assert.match(await shared.locator('meta[name="twitter:image"]').getAttribute("content"), /\/opengraph-image/);
      assert.equal(await shared.getByTestId("world-card-cta").getAttribute("href"), "/en/my-world");
      await shared.close();
      // Only a real club, by its id (PR #196's review): a link naming a club (the first links, or a made-up one) or
      // with an id that isn't a club is a 404, nothing drawn and nothing kept a year.
      const minted = (payload) => Buffer.from(JSON.stringify(payload)).toString("base64url");
      const fakes = [
        "bogus",
        minted([1, "Not A Real Club", "PL", 1, "C", 2031, ["FAC"]]),
        minted([2, "Not A Real Club", "PL", 1, "C", 2031, ["FAC"]]),
        minted([2, 99999998, "PL", 1, "C", 2031, ["FAC"]]),
        // The summary's own version with a club that isn't one (the visitor's), and a name where an id goes.
        minted([3, "ENG", 2031, 99999998, "EL2", 3, [["PL", 1, 0], ["ELC", 2, 0], ["EL1", 3, 0], ["EL2", 4, 0]], [["FAC", 0], ["EFC", 0]], [["PL", [], 0, [], 0], ["ELC", [], 0, [], 0], ["EL1", [], 0, [], 0], ["EL2", [], 0, [], 0]]]),
        minted([3, "ENG", 2031, "Not A Real Club", "EL2", 3, [["PL", 1, 0], ["ELC", 2, 0], ["EL1", 3, 0], ["EL2", 4, 0]], [["FAC", 0], ["EFC", 0]], [["PL", [], 0, [], 0], ["ELC", [], 0, [], 0], ["EL1", [], 0, [], 0], ["EL2", [], 0, [], 0]]]),
      ];
      for (const code of fakes) {
        for (const path of [`/en/my-world/card/${code}`, `/en/my-world/card/${code}/opengraph-image`, `/xx/my-world/card/${code}/opengraph-image`]) {
          const res = await p.request.get(`${BASE_URL}${path}`);
          assert.equal(res.status(), 404, path);
          assert.doesNotMatch(res.headers()["cache-control"] ?? "", /s-maxage=31536000/, `${path}: not kept a year`);
        }
      }
      await p.keyboard.press("Escape");
      // Esc may close the review itself (it's a modal): the header opens it again.
      if (!(await review.isVisible())) await p.getByTestId("world-review-open").click();
      await review.waitFor();
      // Who went up and down: 3, 3, 4 between the leagues, 2 from League Two down to the National League and its 2 clubs up.
      for (const [upper, n] of [["PL", 3], ["ELC", 3], ["EL1", 4], ["EL2", 2]]) {
        assert.equal(await p.locator(`[data-testid="world-moves"][data-upper="${upper}"] li`).count(), 2 * n, upper);
      }
      const nationalLeague = await p.locator('[data-testid="world-moves"][data-upper="EL2"]').innerText();
      assert.ok(nationalLeague.includes("Boreham Wood") && nationalLeague.includes("Harrogate"), "Boreham Wood and Harrogate Town up from the National League");
      assert.ok(nationalLeague.includes("UP FROM THE NATIONAL LEAGUE") && !nationalLeague.includes("NEW"), "real clubs, not new ones");
      // The cup winners, with the leagues' champions (the winner alone, not the final).
      const cupLines = p.getByTestId("world-review-cup");
      assert.equal(await cupLines.count(), 2);
      assert.match(await cupLines.nth(0).innerText(), /^FA Cup:\s+\S.*$/);
      assert.ok(!/beat|final/.test(await cupLines.nth(0).innerText()), "the winner alone, no final");
      assert.match(await cupLines.nth(1).innerText(), /^EFL Cup:\s+\S.*$/);
      assert.ok(!/beat|final/.test(await cupLines.nth(1).innerText()), "the winner alone, no final");
      // "Start next season", in the review's bottom-right corner.
      const start = p.getByTestId("world-start-season");
      assert.equal((await start.innerText()).trim(), "Start next season");
      const [startBox, reviewBox] = [await start.boundingBox(), await p.locator("dialog[open]").boundingBox()];
      assert.ok(reviewBox.x + reviewBox.width - (startBox.x + startBox.width) < 40 && reviewBox.y + reviewBox.height - (startBox.y + startBox.height) < 40, "bottom-right");
      // Saved in the browser: a refresh keeps the world, the review too, until the next season starts.
      await p.reload();
      await review.waitFor();
      assert.equal((await p.getByTestId("world-my-club").innerText()).trim(), name);
      // "Keep viewing tables": the season just finished, its final tables, nothing to play; the next season from the header.
      await p.getByTestId("world-review-keep").click();
      await review.waitFor({ state: "hidden" });
      assert.equal(await picker.inputValue(), String(year));
      assert.deepEqual(await picker.locator("option").allInnerTexts(), [label(year)], "the next season isn't on yet");
      await p.getByTestId("world-past-table").waitFor();
      assert.equal(await p.getByTestId("world-actions").count(), 0);
      await p.getByTestId("world-review-open").click();
      await review.waitFor();
      await startWorldSeason(p);
      assert.equal(await review.count(), 0);
      await p.getByTestId("world-tables").waitFor();
      assert.deepEqual(Object.values(await left()), [380, 559, 557, 557, 123, 93], "the new season's games, play-offs and cups included");
      // The country, before the season's heading: England, the visitor's club's pyramid (the only one so far).
      const seasonCountry = p.getByTestId("world-season-country");
      assert.equal(await seasonCountry.inputValue(), "ENG");
      assert.deepEqual(await seasonCountry.locator("option").allInnerTexts(), ["England (2,269 left)"]);
      assert.ok(
        await p.getByTestId("world-season-heading").evaluate((h) => Boolean(h.compareDocumentPosition(document.querySelector('[data-testid="world-season-country"]')) & Node.DOCUMENT_POSITION_PRECEDING)),
        "the country comes before the heading",
      );
      // Last season, in the picker: its final tables (champions, relegated, the play-off final) and every result, nothing to change.
      assert.deepEqual(await picker.locator("option").allInnerTexts(), [`${label(year + 1)} (this season)`, label(year)]);
      await picker.selectOption(String(year));
      const past = p.locator('[data-testid="world-past-table"] [data-testid="world-row"]');
      await p.locator('[data-testid="world-tabs"] [data-league="PL"]').click();
      assert.equal(await past.count(), 20);
      assert.equal(await p.locator('[data-testid="world-past-table"] [data-note="C"]').count(), 1);
      assert.equal(await p.locator('[data-testid="world-past-table"] [data-note="R"]').count(), 3);
      assert.equal(await p.locator("h2", { hasText: `The ${label(year)} season` }).count(), 1);
      const fixtures = p.getByTestId("world-fixtures");
      assert.equal(await fixtures.getByTestId("matchday-select").inputValue(), "1");
      assert.equal(await fixtures.getByTestId("match-score").count(), 10, "matchday 1's results");
      assert.equal(await fixtures.locator("input").count(), 0, "nothing to change");
      assert.equal(await fixtures.getByTestId("match-dice-button").count(), 0);
      assert.equal(await p.getByTestId("world-actions").count(), 0, "no buttons for a finished season");
      const firstPl = await past.evaluateAll((r) => r.map((x) => x.innerText));
      await p.locator('[data-testid="world-tabs"] [data-league="ELC"]').click();
      assert.equal(await past.count(), 24);
      assert.match(await p.getByTestId("world-past-final").innerText(), /^Play-off final: .+ \d+–\d+/);
      await fixtures.getByTestId("matchday-select").selectOption("-1");
      assert.equal(await fixtures.getByTestId("playoff-tie").count(), 5, "the eliminators, the semi-finals and the final");
      assert.equal(await fixtures.getByTestId("playoff-result").count(), 5);
      // Last season's FA Cup: every round with its scores (the final's bracket first), the winner and its road, nothing to change.
      await p.locator('[data-testid="world-tabs"] [data-league="FAC"]').click();
      const pastCup = p.getByTestId("world-past-cup");
      await pastCup.waitFor();
      assert.equal(await p.locator("h2", { hasText: `The ${label(year)} season` }).count(), 1);
      assert.equal(await pastCup.getByTestId("cup-bracket").count(), 1, "opens on the final");
      assert.equal(await pastCup.locator('[data-testid="cup-tie"][data-round="7"]').count(), 1);
      assert.match(await pastCup.getByTestId("champion").innerText(), new RegExp(`FA Cup ${label(year)} winner[\\s\\S]*Road to the final[\\s\\S]*Final:`, "i"));
      await p.locator('[data-testid="round-bar"] [role="tab"]').first().click();
      assert.equal(await pastCup.getByTestId("cup-tie").count(), 40);
      assert.equal(await pastCup.getByTestId("match-score").count(), 40, "every result");
      assert.equal(await pastCup.locator("input:not([type=search])").count(), 0, "nothing to change (the club search stays)");
      assert.equal(await pastCup.getByTestId("match-dice-button").count(), 0);
      assert.equal(await p.getByTestId("world-actions").count(), 0);
      await p.locator('[data-testid="world-tabs"] [data-league="ELC"]').click();
      // Back to this season, with its buttons.
      await picker.selectOption(String(year + 1));
      assert.equal(await p.getByTestId("world-actions").count(), 1);
      // Another season: the older one is still there, exactly as it was.
      await playOut();
      await p.getByTestId("world-end-season").click();
      await review.waitFor();
      await startWorldSeason(p);
      assert.deepEqual(await picker.locator("option").allInnerTexts(), [`${label(year + 2)} (this season)`, label(year + 1), label(year)]);
      await picker.selectOption(String(year));
      await p.locator('[data-testid="world-tabs"] [data-league="PL"]').click();
      assert.deepEqual(await past.evaluateAll((r) => r.map((x) => x.innerText)), firstPl, "the Premier League two seasons ago, unchanged");
      // Past Winners, beside the season picker: this world's two seasons on top of the real history, newest first, the table and
      // fixtures put away; a league without a real history yet says so; kept by the save.
      await picker.selectOption(String(year + 2));
      const winners = p.getByTestId("world-past-winners");
      const tableView = p.getByTestId("world-table-view");
      assert.deepEqual([await tableView.getAttribute("aria-pressed"), await winners.getAttribute("aria-pressed")], ["true", "false"], "the table shown, its button pressed");
      await winners.click();
      await p.getByTestId("world-winners").waitFor();
      assert.deepEqual([await tableView.getAttribute("aria-pressed"), await winners.getAttribute("aria-pressed")], ["false", "true"]);
      for (const id of ["world-table", "world-fixtures", "world-actions"]) assert.equal(await p.getByTestId(id).count(), 0, id);
      const worldRows = p.locator('[data-testid="world-winners"] [data-testid="past-winners-row"]');
      assert.equal(await worldRows.count(), 2 + 138, "two world seasons, then every real one");
      assert.deepEqual(await worldRows.evaluateAll((r) => r.slice(0, 3).map((x) => x.dataset.world ?? "")), ["true", "true", ""]);
      const worldSeason = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
      assert.match(await worldRows.nth(0).innerText(), new RegExp(`${worldSeason(year + 1)}[\\s\\S]*My World`, "i"));
      assert.match(await worldRows.nth(1).innerText(), new RegExp(`${worldSeason(year)}[\\s\\S]*My World`, "i"));
      assert.match(await worldRows.nth(2).innerText(), /2025-26[\s\S]*Arsenal/);
      // The first world season's champion, as its final table has it.
      const champion = (await worldRows.nth(1).locator('[data-place="champion"]').innerText()).replace(/\s*\d+ pts\s*$/, "").trim();
      assert.ok(champion && firstPl[0].includes(champion), `${champion} won the first Premier League season`);
      await p.locator('[data-testid="world-tabs"] [data-league="EL2"]').click();
      await p.getByTestId("past-winners-coming-soon").waitFor();
      assert.equal(await worldRows.count(), 2, "League Two: the world's seasons only");
      // A cup has its Past Winners beside the season picker too: this world's two finals (winner and runner-up), its real history to come.
      await p.locator('[data-testid="world-tabs"] [data-league="FAC"]').click();
      assert.equal(await p.getByTestId("world-table-view").innerText(), "Fixtures");
      await p.getByTestId("world-past-winners").click();
      const cupWinners = p.locator('[data-testid="world-winners"][data-cup="FAC"]');
      await cupWinners.waitFor();
      assert.equal(await cupWinners.getByTestId("past-winners-coming-soon").count(), 1);
      assert.equal(await cupWinners.getByTestId("past-winners-row").count(), 2);
      assert.match(await cupWinners.getByTestId("past-winners-row").first().innerText(), new RegExp(`${worldSeason(year + 1)}[\\s\\S]*My World`, "i"));
      assert.equal(await p.getByTestId("world-actions").count(), 0, "the rounds and their buttons put away");
      await p.getByTestId("world-table-view").click();
      await p.getByTestId("world-actions").waitFor();
      await p.locator('[data-testid="world-tabs"] [data-league="EL2"]').click();
      // The Table button brings the table and fixtures back.
      await tableView.click();
      await p.getByTestId("world-table").waitFor();
      assert.equal(await p.getByTestId("world-winners").count(), 0);
      assert.equal(await p.getByTestId("world-fixtures").count(), 1);
      assert.equal(await tableView.getAttribute("aria-pressed"), "true");
      await p.reload();
      await p.getByTestId("world-past-winners").click();
      await p.locator('[data-testid="world-tabs"] [data-league="PL"]').click();
      assert.equal(await p.locator('[data-testid="world-winners"] [data-testid="past-winners-row"][data-world="true"]').count(), 2, "kept by the save");
      await p.getByTestId("world-table-view").click();
      await p.getByTestId("world-table").waitFor();
      // The club's path, a tap away on the strip: two seasons, the latest first (the first in League Two), each with what came of it.
      await p.getByTestId("world-path-toggle").click();
      assert.equal(await p.getByTestId("world-path-toggle").getAttribute("aria-pressed"), "true");
      assert.equal(await p.getByTestId("world-table").count(), 0, "the club's seasons instead of the table");
      const path = p.getByTestId("world-path-step");
      assert.equal(await path.count(), 2);
      assert.equal(await path.last().getAttribute("data-league"), "EL2");
      assert.ok((await path.first().innerText()).startsWith(label(year + 1)), "the latest season first");
      const outcomes = ["champions", "promoted", "playoffWinners", "playoffs", "relegated", "out", "championsLeague", "europaLeague", "conferenceLeague", "neutral", "nationalLeague"];
      for (const o of await path.evaluateAll((rows) => rows.map((r) => r.dataset.outcome))) assert.ok(outcomes.includes(o), o);
      assert.ok(!(await p.getByTestId("world-path").innerText()).includes("Stayed"));
      // Any club's seasons, by country, league and club: England, the visitor's league and club to begin with.
      const [country, leaguePick, clubPick] = ["world-path-country", "world-path-league", "world-path-club"].map((id) => p.getByTestId(id));
      assert.equal(await country.inputValue(), "ENG");
      assert.deepEqual(await country.locator("option").allInnerTexts(), ["England"]);
      assert.deepEqual(await leaguePick.locator("option").allInnerTexts(), ["Premier League", "Championship", "League One", "League Two"]);
      const myLeague = await leaguePick.inputValue();
      const myId = await clubPick.inputValue();
      assert.equal((await clubPick.locator("option:checked").innerText()).trim(), name);
      const heading = () => p.getByTestId("world-path").locator("h2").innerText();
      const myHeading = await heading();
      // The Premier League's twenty clubs; another club's seasons.
      await leaguePick.selectOption("PL");
      assert.equal(await clubPick.locator("option").count(), 20);
      const other = await clubPick.locator("option").nth(3).getAttribute("value");
      await clubPick.selectOption(other);
      assert.equal(await clubPick.inputValue(), other);
      assert.notEqual(await heading(), myHeading);
      assert.equal(await path.count(), 2, "its two seasons");
      // The visitor's league again: its club again.
      await leaguePick.selectOption(myLeague);
      assert.equal(await clubPick.inputValue(), myId);
      assert.equal(await heading(), myHeading);
      // A new world: asked first; cancelling keeps this one, confirming deletes it (for good, after a refresh too).
      await p.getByTestId("world-new-button").click();
      await p.getByTestId("world-new-cancel").click();
      assert.equal(await world.count(), 1);
      await p.getByTestId("world-new-button").click();
      await p.getByTestId("world-new-confirm").click();
      await p.getByTestId("world-setup").waitFor();
      await p.reload();
      await p.getByTestId("world-setup").waitFor();
      // A save from an older version: set aside with a note, a new world starts (no crash).
      await p.evaluate(() => localStorage.setItem("footsimu:my-world", JSON.stringify({ version: 0, pyramid: "ENG" })));
      await p.reload();
      await p.getByTestId("world-reset").waitFor();
      assert.equal(await p.evaluate(() => localStorage.getItem("footsimu:my-world")), null);
      await p.close();

      // Phones: "Your world" as a bar above the tab bar while the set-up is on screen (never over a club or the footer).
      for (const [width, height] of [[390, 844], [360, 760]]) {
        const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true });
        const q = await ctx.newPage();
        await q.goto(`${BASE_URL}/en/my-world`);
        await q.getByTestId("world-setup").waitFor();
        assert.equal(await q.evaluate(() => document.documentElement.scrollWidth), width, `${width}px: no sideways scroll`);
        const bar = q.getByTestId("world-panel");
        assert.equal(await bar.evaluate((e) => getComputedStyle(e).position), "sticky");
        const [barBox, tabBox] = [await bar.boundingBox(), await q.getByTestId("tab-bar").boundingBox()];
        assert.ok(barBox.y + barBox.height <= tabBox.y + 1, `${width}px: the bar on the tab bar`);
        const create = q.getByTestId("world-next");
        assert.ok((await create.boundingBox()).height >= 44, `${width}px: a 44px button`);
        assert.ok(await create.isDisabled());
        assert.match((await bar.innerText()).replace(/\s+/g, " "), /Pick a country to start Step 1 of 3/);
        await q.locator('[data-testid="world-country"][data-country="ENG"]').tap();
        await q.getByTestId("world-next").click();
        await q.locator('[data-testid="world-league"][data-league="EL2"]').tap();
        const last = q.getByTestId("world-club").last();
        await last.scrollIntoViewIfNeeded();
        await q.evaluate(() => window.scrollBy(0, 200));
        const [lastBox, barNow] = [await last.boundingBox(), await bar.boundingBox()];
        assert.ok(lastBox.y + lastBox.height <= barNow.y + 1 || (await bar.evaluate((e) => getComputedStyle(e).visibility)) === "hidden", `${width}px: the last club clear of the bar`);
        await last.tap();
        assert.ok(await q.getByTestId("world-create").isEnabled(), "a club: Create");
        await q.locator("footer").scrollIntoViewIfNeeded();
        const panelEnd = await bar.boundingBox();
        assert.ok(panelEnd.y + panelEnd.height <= (await q.locator("footer").boundingBox()).y + 1, `${width}px: no bar over the footer`);
        await ctx.close();
      }

      // Every language, on a phone and a desktop: the page loads and fits; a season is played out, the next one starts, last season's table opens.
      for (const [locale, title, end, next] of [["en", "My World", /^Finish season & review$/, /^Start next season$/], ["pt", "Meu mundo", /^Encerrar temporada e ver o resumo$/, /^Iniciar próxima temporada$/], ["es", "Mi mundo", /^Terminar temporada y ver el resumen$/, /^Empezar próxima temporada$/]]) {
        for (const phone of [true, false]) {
          const ctx = await browser.newContext(phone ? { viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } });
          const q = await ctx.newPage();
          await q.goto(`${BASE_URL}/${locale}/my-world`);
          assert.equal(await q.locator("h1").innerText(), title);
          await q.getByTestId("world-setup").waitFor();
          const width = phone ? 360 : 1280;
          assert.ok(await q.evaluate((w) => document.documentElement.scrollWidth <= w, width), `${locale} ${phone ? "phone" : "desktop"}: no sideways scroll`);
          if (phone && locale !== "en") {
            await q.locator('[data-testid="world-country"][data-country="ENG"]').tap();
            await q.getByTestId("world-next").click();
            await q.locator('[data-testid="world-league"][data-league="PL"]').tap();
            await q.getByTestId("world-club").first().tap();
            await q.getByTestId("world-create").tap();
            await q.getByTestId("world").waitFor();
            const now = Number(await q.getByTestId("world").getAttribute("data-year"));
            // The fixtures on a phone: a full fingertip for each dice.
            assert.equal(Math.round((await q.getByTestId("match-dice-button").first().boundingBox()).height), 44);
            await q.getByTestId("match-dice-button").first().tap();
            assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= 360), `${locale}: the fixtures fit a phone`);
            for (const code of ["PL", "ELC", "EL1", "EL2", "FAC", "EFC"]) {
              await q.locator(`[data-testid="world-tabs"] [data-league="${code}"]`).tap();
              await q.getByTestId("world-simulate-rest").tap();
            }
            assert.match((await q.getByTestId("world-end-season").innerText()).trim(), end);
            await q.getByTestId("world-end-season").tap();
            await q.getByTestId("world-review").waitFor();
            assert.match((await q.getByTestId("world-start-season").innerText()).trim(), next);
            await startWorldSeason(q, "tap");
            await q.getByTestId("world-season-select").selectOption(String(now));
            await q.locator('[data-testid="world-tabs"] [data-league="PL"]').tap();
            assert.equal(await q.locator('[data-testid="world-past-table"] [data-testid="world-row"]').count(), 20, "the Premier League's final table");
            assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= 360), `${locale}: the world fits a phone`);
          }
          await ctx.close();
        }
      }
    });

    await step("My World with England and Spain: a Segunda División club, Spain's tabs (La Liga, Segunda División, Copa del Rey) behind the country picker, the games left by country, both pyramids ended together (the Segunda's four down to the Primera Federación), Spain's past season and its Past Winners (the world's season on top of the real history)", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/my-world`);
      await p.getByTestId("world-setup").waitFor();
      await p.locator('[data-testid="world-country"][data-country="ENG"]').click();
      await p.locator('[data-testid="world-country"][data-country="ESP"]').click();
      await p.getByTestId("world-next").click();
      await p.locator('[data-testid="world-league"][data-league="SD"]').click();
      const clubs = p.getByTestId("world-club");
      assert.equal(await clubs.count(), 22);
      const name = (await clubs.nth(2).innerText()).trim();
      await clubs.nth(2).click();
      assert.match(await p.getByTestId("world-summary").innerText(), /in the Segunda División, starting with the \d{4}\/\d{2} season\. Your world plays England and Spain\.$/);
      await p.getByTestId("world-create").click();
      const world = p.getByTestId("world");
      await world.waitFor();
      const year = Number(await world.getAttribute("data-year"));
      const label = (y) => `${y}/${String((y + 1) % 100).padStart(2, "0")}`;
      assert.equal((await p.getByTestId("world-my-club").innerText()).trim(), name);
      assert.equal((await p.getByTestId("world-season-tag").innerText()).trim(), `Season ${label(year)}`);
      assert.ok((await p.getByTestId("world-season").innerText()).startsWith("Segunda División"));
      // The season opens on the club's country: Spain's three competitions as tabs; England's six behind the country picker.
      const picker = p.getByTestId("world-season-country");
      const countryNames = async () => (await picker.locator("option").allInnerTexts()).map((o) => o.replace(/ \((Done|[\d,]+ left)\)$/, ""));
      assert.equal(await picker.inputValue(), "ESP");
      assert.deepEqual(await countryNames(), ["England", "Spain"]);
      assert.deepEqual(await p.locator('[data-testid="world-tabs"] [role="tab"]').allInnerTexts(), ["La Liga", "Segunda División", "Copa del Rey"]);
      assert.equal(await p.locator('[data-testid="world-tabs"] [aria-selected="true"]').getAttribute("data-league"), "SD");
      assert.equal(await p.locator('[data-testid="world-table"] [data-testid="world-row"]').count(), 22);
      // The games left: one pill per country (the one shown pressed), then the shown country's competitions.
      const countryPill = (c) => p.locator(`[data-testid="world-left-country"][data-country="${c}"]`);
      const pressed = async () => p.getByTestId("world-left-country").evaluateAll((els) => els.map((e) => [e.dataset.country, e.getAttribute("aria-pressed")]));
      assert.deepEqual(await pressed(), [["ENG", "false"], ["ESP", "true"]]);
      const left = async () => Object.fromEntries(await p.getByTestId("world-left").evaluateAll((els) => els.map((e) => [e.dataset.league, Number(e.dataset.left)])));
      assert.deepEqual(Object.keys(await left()), ["PD", "SD", "CDR"]);
      await picker.selectOption("ENG");
      assert.deepEqual(await pressed(), [["ENG", "true"], ["ESP", "false"]], "picked in the strip: pressed in the header too");
      assert.deepEqual(await p.locator('[data-testid="world-tabs"] [role="tab"]').allInnerTexts(), ["Premier League", "Championship", "League One", "League Two", "FA Cup", "EFL Cup"]);
      assert.deepEqual(Object.keys(await left()), ["PL", "ELC", "EL1", "EL2", "FAC", "EFC"]);
      await countryPill("ESP").click();
      assert.equal(await picker.inputValue(), "ESP", "a country's pill shows it");
      // One total for the season, every country's games left added up; each country's own, every competition's added up.
      const leftAll = async () => {
        const all = {};
        for (const c of ["ENG", "ESP"]) {
          await countryPill(c).click();
          const own = await left();
          assert.equal(Number(await countryPill(c).getAttribute("data-left")), Object.values(own).reduce((x, y) => x + y, 0), c);
          Object.assign(all, own);
        }
        return all;
      };
      const before = await leftAll();
      assert.equal(Number(await p.getByTestId("world-left-total").getAttribute("data-left")), Object.values(before).reduce((x, y) => x + y, 0));
      assert.deepEqual(Object.keys(before), ["PL", "ELC", "EL1", "EL2", "FAC", "EFC", "PD", "SD", "CDR"]);
      assert.deepEqual([before.CDR], [137], "the Copa del Rey's games: a two-legged qualifying round to the final");
      // Every competition played out from its games-left pill (which opens its tab); then the season ends for both countries.
      for (const [c, codes] of [["ENG", ["PL", "ELC", "EL1", "EL2", "FAC", "EFC"]], ["ESP", ["PD", "SD", "CDR"]]]) {
        await countryPill(c).click();
        for (const code of codes) {
          await p.locator(`[data-testid="world-left"][data-league="${code}"]`).click();
          assert.equal(await p.locator('[data-testid="world-tabs"] [aria-selected="true"]').getAttribute("data-league"), code);
          if ((await left())[code] > 0) await p.getByTestId("world-simulate-rest").click();
          await p.locator(`[data-testid="world-left"][data-league="${code}"][data-left="0"]`).waitFor();
        }
      }
      await p.getByTestId("world-end-season").click();
      const review = p.getByTestId("world-review");
      await review.waitFor();
      // The review, one country at a time: the club's country first (Spain), England behind its country picker, between the headline and the champions.
      const reviewCountry = p.getByTestId("world-review-country");
      assert.equal(await reviewCountry.inputValue(), "ESP");
      assert.deepEqual(await reviewCountry.locator("option").allInnerTexts(), ["England", "Spain"]);
      assert.ok(
        await reviewCountry.evaluate((el) => {
          const headline = document.querySelector('[data-testid="world-review-headline"]');
          const champions = [...document.querySelectorAll('[data-testid="world-review"] h3')].find((h) => h.textContent.trim().toLowerCase() === "champions");
          return Boolean(headline.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && Boolean(el.compareDocumentPosition(champions) & Node.DOCUMENT_POSITION_FOLLOWING);
        }),
        "between the headline and Champions",
      );
      assert.equal(await p.locator('[data-testid="world-review"] li', { hasText: /^(La Liga|Segunda División):/ }).count(), 2, "Spain's champions");
      assert.equal(await p.locator('[data-testid="world-review"] li', { hasText: /^Premier League:/ }).count(), 0, "England's behind the picker");
      assert.equal(await p.getByTestId("world-review-cup").count(), 1);
      assert.match(await p.getByTestId("world-review-cup").nth(0).innerText(), /^Copa del Rey:/);
      assert.equal(await p.getByTestId("world-moves").count(), 2);
      assert.equal(await p.locator('[data-testid="world-moves"][data-upper="PD"] li').count(), 6, "three up, three down");
      await reviewCountry.selectOption("ENG");
      assert.equal(await p.locator('[data-testid="world-review"] li', { hasText: /^Premier League:/ }).count(), 1);
      assert.equal(await p.getByTestId("world-review-cup").count(), 2);
      assert.match(await p.getByTestId("world-review-cup").nth(0).innerText(), /^FA Cup:/);
      assert.equal(await p.getByTestId("world-moves").count(), 4);
      assert.equal(await p.locator('[data-testid="world-moves"][data-upper="EL2"] li').count(), 4);
      await reviewCountry.selectOption("ESP");
      const segunda = await p.locator('[data-testid="world-moves"][data-upper="SD"]').innerText();
      assert.equal(await p.locator('[data-testid="world-moves"][data-upper="SD"] li').count(), 8, "four up from the Primera Federación, four down to it");
      assert.ok(segunda.includes("UP FROM THE PRIMERA FEDERACIÓN") && segunda.includes("DOWN TO THE PRIMERA FEDERACIÓN") && !segunda.includes("NEW"), "real Copa del Rey sides come up");
      await startWorldSeason(p);
      await p.getByTestId("world-left-card").waitFor();
      assert.deepEqual(Object.values(await leftAll()), [380, 559, 557, 557, 123, 93, 380, 468, 137], "both countries' new seasons: leagues, play-offs and cups");
      // Last season's Segunda: its table (four relegated, the play-off final) and the club's seasons list.
      await p.getByTestId("world-season-select").selectOption(String(year));
      await p.locator('[data-testid="world-tabs"] [data-league="SD"]').click();
      assert.equal(await p.locator('[data-testid="world-past-table"] [data-testid="world-row"]').count(), 22);
      assert.equal(await p.locator('[data-testid="world-past-table"] [data-note="R"]').count(), 4);
      assert.match(await p.getByTestId("world-past-final").innerText(), /^Play-off final: .+ \d+–\d+/);
      await p.getByTestId("world-path-toggle").click();
      assert.equal(await p.getByTestId("world-path-step").count(), 1);
      assert.deepEqual(await p.getByTestId("world-path-league").locator("option").allInnerTexts(), ["La Liga", "Segunda División"], "the club's seasons: Spain's leagues");
      assert.equal(await p.getByTestId("world-path-country").inputValue(), "ESP");
      await p.getByTestId("world-path-toggle").click();
      // Spain's Past Winners: La Liga's real history (1929 on) with the world's season on top; the Segunda's, the world's season only.
      await p.getByTestId("world-season-select").selectOption(String(year + 1));
      await p.locator('[data-testid="world-tabs"] [data-league="PD"]').click();
      await p.getByTestId("world-past-winners").click();
      await p.getByTestId("world-winners").waitFor();
      assert.equal(await p.getByTestId("past-winners-coming-soon").count(), 0);
      const laLiga = p.locator('[data-testid="world-winners"] [data-testid="past-winners-row"]');
      assert.equal(await laLiga.first().getAttribute("data-world"), "true", "the world's season first");
      assert.equal(await p.locator('[data-testid="world-winners"] [data-testid="past-winners-row"][data-world="true"]').count(), 1);
      assert.ok((await laLiga.count()) > 90, "every real season since 1929");
      await p.getByTestId("world-table-view").click();
      await p.locator('[data-testid="world-tabs"] [data-league="SD"]').click();
      await p.getByTestId("world-past-winners").click();
      await p.getByTestId("world-winners").waitFor();
      assert.equal(await p.getByTestId("past-winners-coming-soon").count(), 0);
      const segundaRows = p.locator('[data-testid="world-winners"] [data-testid="past-winners-row"]');
      assert.equal(await segundaRows.first().getAttribute("data-world"), "true", "the world's season first");
      assert.equal(await p.locator('[data-testid="world-winners"] [data-testid="past-winners-row"][data-world="true"]').count(), 1);
      assert.equal(await segundaRows.count(), 118, "the Segunda: the world's season and every real one since 1929");
      await p.getByTestId("world-table-view").click();
      // Saved: a reload keeps both countries.
      await p.reload();
      await p.getByTestId("world-tables").waitFor();
      assert.deepEqual(await countryNames(), ["England", "Spain"]);
      assert.equal(await p.getByTestId("world-left-country").count(), 2);
      await p.close();
    });

    await step("My World with Germany: a 2. Bundesliga club, Germany's tabs (Bundesliga, 2. Bundesliga, DFB-Pokal), the relegation play-off as the 2. Bundesliga's play-off (the Bundesliga's 16th v the 3rd, waiting for both leagues), the season ended, the past season's tie", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/my-world`);
      await p.getByTestId("world-setup").waitFor();
      await p.locator('[data-testid="world-country"][data-country="GER"]').click();
      await p.getByTestId("world-next").click();
      assert.deepEqual(await p.getByTestId("world-league").evaluateAll((els) => els.map((e) => e.dataset.league)), ["BL1", "BL2"]);
      await p.locator('[data-testid="world-league"][data-league="BL2"]').click();
      const clubs = p.getByTestId("world-club");
      assert.equal(await clubs.count(), 18);
      await clubs.nth(2).click();
      assert.match(await p.getByTestId("world-summary").innerText(), /in the 2\. Bundesliga, starting with the \d{4}\/\d{2} season\. Your world plays Germany\.$/);
      await p.getByTestId("world-create").click();
      const world = p.getByTestId("world");
      await world.waitFor();
      const year = Number(await world.getAttribute("data-year"));
      assert.match((await p.getByTestId("world-season-country").locator("option").allInnerTexts()).join("|"), /^Germany \([\d,]+ left\)$/);
      assert.deepEqual(await p.locator('[data-testid="world-tabs"] [role="tab"]').allInnerTexts(), ["Bundesliga", "2. Bundesliga", "DFB-Pokal"]);
      assert.equal(await p.locator('[data-testid="world-table"] [data-testid="world-row"]').count(), 18);
      const left = async () => Object.fromEntries(await p.getByTestId("world-left").evaluateAll((els) => els.map((e) => [e.dataset.league, Number(e.dataset.left)])));
      assert.deepEqual(Object.keys(await left()), ["BL1", "BL2", "DFB"]);
      assert.equal((await left()).DFB, 63, "the DFB-Pokal's games: 64 clubs from the first round");
      // The 2. Bundesliga's play-off: the tie with the Bundesliga's 16th, its places named until the clubs are known.
      const fixtures = p.getByTestId("world-fixtures");
      await fixtures.getByTestId("matchday-select").selectOption("-1");
      assert.equal(await fixtures.getByTestId("playoff-tie").count(), 1);
      const tieText = await fixtures.getByTestId("playoff-tie").innerText();
      assert.ok(tieText.includes("16th in the Bundesliga") && tieText.includes("3rd in the 2. Bundesliga"), tieText);
      // The 2. Bundesliga played out: its two play-off games wait for the Bundesliga; then the Bundesliga, and the tie can be played.
      await p.getByTestId("world-simulate-rest").click();
      assert.equal((await left()).BL2, 2, "the tie's two legs left");
      await p.locator('[data-testid="world-left"][data-league="BL1"]').click();
      await p.getByTestId("world-simulate-rest").click();
      await p.locator('[data-testid="world-left"][data-league="BL1"][data-left="0"]').waitFor();
      await p.locator('[data-testid="world-left"][data-league="BL2"]').click();
      assert.equal(await fixtures.getByTestId("matchday-select").inputValue(), "-1", "opens on the play-off");
      assert.equal(await fixtures.getByTestId("match-row").count(), 2, "both legs, clubs known");
      await p.getByTestId("world-simulate-rest").click();
      await p.locator('[data-testid="world-left"][data-league="BL2"][data-left="0"]').waitFor();
      await p.locator('[data-testid="world-left"][data-league="DFB"]').click();
      await p.getByTestId("world-simulate-rest").click();
      await p.locator('[data-testid="world-left"][data-league="DFB"][data-left="0"]').waitFor();
      await p.getByTestId("world-end-season").click();
      const review = p.getByTestId("world-review");
      await review.waitFor();
      assert.equal(await p.getByTestId("world-review-country").inputValue(), "GER");
      assert.equal(await p.locator('[data-testid="world-review"] li', { hasText: /^(Bundesliga|2\. Bundesliga):/ }).count(), 2);
      assert.match(await p.getByTestId("world-review-cup").innerText(), /^DFB-Pokal:/);
      const moves = await p.locator('[data-testid="world-moves"][data-upper="BL1"] li').count();
      assert.ok(moves === 4 || moves === 6, `two or three each way (${moves / 2}), the play-off deciding`);
      const lower = await p.locator('[data-testid="world-moves"][data-upper="BL2"]').innerText();
      assert.ok(lower.includes("UP FROM THE 3. LIGA") && lower.includes("DOWN TO THE 3. LIGA"), lower);
      assert.equal(await p.locator('[data-testid="world-moves"][data-upper="BL2"] li').count(), 4);
      await startWorldSeason(p);
      await p.getByTestId("world-tables").waitFor();
      assert.deepEqual(Object.values(await left()), [306, 308, 63], "the new season: 306 games each, the tie's two legs, the cup's 63");
      // Last season's 2. Bundesliga: the tie as its play-off, both legs scored, and its final line.
      await p.getByTestId("world-season-select").selectOption(String(year));
      await p.locator('[data-testid="world-tabs"] [data-league="BL2"]').click();
      assert.match(await p.getByTestId("world-past-final").innerText(), /^Play-off final: .+ \d+–\d+/);
      await fixtures.getByTestId("matchday-select").selectOption("-1");
      assert.equal(await fixtures.getByTestId("playoff-tie").count(), 1);
      // Both legs, and the shoot-out's score when the tie was level on aggregate.
      const scores = await fixtures.getByTestId("match-score").count();
      assert.ok(scores === 2 || scores === 3, `${scores} scores`);
      await p.close();
    });

    await step("My World with Italy: a Serie B club, Italy's tabs (Serie A, Serie B, Coppa Italia), Serie B's play-off and its play-out (16th v 17th) under its own entry, the season ended with four down to Serie C and four up, the past season's play-out", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/my-world`);
      await p.getByTestId("world-setup").waitFor();
      await p.locator('[data-testid="world-country"][data-country="ITA"]').click();
      await p.getByTestId("world-next").click();
      assert.deepEqual(await p.getByTestId("world-league").evaluateAll((els) => els.map((e) => e.dataset.league)), ["SA", "SB"]);
      await p.locator('[data-testid="world-league"][data-league="SB"]').click();
      const clubs = p.getByTestId("world-club");
      assert.equal(await clubs.count(), 20);
      await clubs.nth(2).click();
      assert.match(await p.getByTestId("world-summary").innerText(), /in Serie B, starting with the \d{4}\/\d{2} season\. Your world plays Italy\.$/);
      await p.getByTestId("world-create").click();
      const world = p.getByTestId("world");
      await world.waitFor();
      const year = Number(await world.getAttribute("data-year"));
      assert.match((await p.getByTestId("world-season-country").locator("option").allInnerTexts()).join("|"), /^Italy \([\d,]+ left\)$/);
      assert.deepEqual(await p.locator('[data-testid="world-tabs"] [role="tab"]').allInnerTexts(), ["Serie A", "Serie B", "Coppa Italia"]);
      assert.equal(await p.locator('[data-testid="world-table"] [data-testid="world-row"]').count(), 20);
      const left = async () => Object.fromEntries(await p.getByTestId("world-left").evaluateAll((els) => els.map((e) => [e.dataset.league, Number(e.dataset.left)])));
      assert.deepEqual(Object.keys(await left()), ["SA", "SB", "CIT"]);
      // Serie B's fixtures end with the play-off and the play-out, the play-out's places until the league is complete.
      const fixtures = p.getByTestId("world-fixtures");
      const select = fixtures.getByTestId("matchday-select");
      assert.deepEqual(await select.locator("option").evaluateAll((els) => els.slice(-2).map((o) => [o.value, o.textContent])), [["-1", "Play-off"], ["-2", "Play-out"]]);
      await select.selectOption("-2");
      assert.equal(await fixtures.getByTestId("playoff-tie").count(), 1);
      assert.match(await fixtures.getByTestId("playoff-tie").innerText(), /^16th place × 17th place\n[\s\S]*16th place hosts the 2nd leg and stays up if the aggregate is level\./);
      // Serie B played out: the play-off and the play-out decided (or the play-out skipped, the 17th too far behind), nothing left.
      await p.getByTestId("world-simulate-rest").click();
      await p.locator('[data-testid="world-left"][data-league="SB"][data-left="0"]').waitFor();
      await select.selectOption("-2");
      const skipped = await fixtures.getByTestId("playoff-cancelled").count();
      if (skipped) assert.match(await fixtures.getByTestId("playoff-cancelled").innerText(), /^No play-out this season: .+ finished 5 or more points behind .+ and go straight down\.$/);
      else assert.deepEqual(await fixtures.getByTestId("match-row").evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll("input")].every((i) => i.value !== ""))), [true, true], "both legs scored");
      await p.locator('[data-testid="world-left"][data-league="SA"]').click();
      await p.getByTestId("world-simulate-rest").click();
      await p.locator('[data-testid="world-left"][data-league="SA"][data-left="0"]').waitFor();
      await p.locator('[data-testid="world-left"][data-league="CIT"]').click();
      await p.getByTestId("world-simulate-rest").click();
      await p.locator('[data-testid="world-left"][data-league="CIT"][data-left="0"]').waitFor();
      await p.getByTestId("world-end-season").click();
      const review = p.getByTestId("world-review");
      await review.waitFor();
      assert.equal(await p.getByTestId("world-review-country").inputValue(), "ITA");
      assert.equal(await p.locator('[data-testid="world-review"] li', { hasText: /^(Serie A|Serie B):/ }).count(), 2);
      assert.match(await p.getByTestId("world-review-cup").innerText(), /^Coppa Italia:/);
      assert.equal(await p.locator('[data-testid="world-moves"][data-upper="SA"] li').count(), 6, "three each way");
      const lower = await p.locator('[data-testid="world-moves"][data-upper="SB"]').innerText();
      assert.ok(lower.includes("UP FROM SERIE C") && lower.includes("DOWN TO SERIE C"), lower);
      assert.equal(await p.locator('[data-testid="world-moves"][data-upper="SB"] li').count(), 8, "four each way: the bottom three and the play-out's loser, the four Serie C clubs up");
      await startWorldSeason(p);
      await p.getByTestId("world-tables").waitFor();
      assert.deepEqual(Object.values(await left()), [380, 390, 45], "the new season: 380 games each, Serie B's eight play-off games and the play-out's two, the cup's 45");
      // Last season's Serie B: its play-off final, and its play-out under its own entry when it was played.
      await p.getByTestId("world-season-select").selectOption(String(year));
      await p.locator('[data-testid="world-tabs"] [data-league="SB"]').click();
      if (await p.getByTestId("world-past-final").count()) assert.match(await p.getByTestId("world-past-final").innerText(), /^Play-off final: .+ \d+–\d+/);
      const entries = await select.locator("option").evaluateAll((els) => els.map((o) => o.value));
      assert.equal(entries.includes("-2"), !skipped, "the play-out's entry when it was played");
      if (!skipped) {
        await select.selectOption("-2");
        assert.equal(await fixtures.getByTestId("playoff-tie").count(), 1);
        assert.equal(await fixtures.getByTestId("match-score").count(), 2);
      }
      await p.close();
    });

    await step("My World with England and Brazil: each country's seasons as it plays them (2026/27 in England, 2026 in Brazil)", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/my-world`);
      await p.getByTestId("world-setup").waitFor();
      await p.locator('[data-testid="world-country"][data-country="ENG"]').click();
      await p.locator('[data-testid="world-country"][data-country="BRA"]').click();
      await p.getByTestId("world-next").click();
      await p.locator('[data-testid="world-league"][data-league="BSA"]').click();
      await p.getByTestId("world-club").nth(0).click();
      await p.getByTestId("world-create").click();
      const world = p.getByTestId("world");
      await world.waitFor();
      const year = Number(await world.getAttribute("data-year"));
      const split = `${year}/${String((year + 1) % 100).padStart(2, "0")}`;
      // The club's own season, and Brazil's tables: calendar years.
      assert.match(await p.getByTestId("world-season-tag").innerText(), new RegExp(`\\b${year}\\b(?!/)`));
      const seasonCountry = p.getByTestId("world-season-country");
      await seasonCountry.selectOption("BRA");
      assert.equal(await p.getByTestId("world-season-select").locator("option").first().innerText(), `${year} (this season)`);
      assert.match(await p.getByTestId("world-season-heading").innerText(), new RegExp(`The ${year} season`));
      await p.locator('[data-testid="world-tabs"] [data-league="CDB"]').click();
      assert.equal(await p.getByTestId("world-season-select").locator("option").first().innerText(), `${year} (this season)`, "the Copa do Brasil too");
      // England's: split years.
      await seasonCountry.selectOption("ENG");
      assert.equal(await p.getByTestId("world-season-select").locator("option").first().innerText(), `${split} (this season)`);
      assert.match(await p.getByTestId("world-season-heading").innerText(), new RegExp(`The ${split} season`));
      await p.close();
    });

    await step("My World with Brazil: a Série B club, Brazil's tabs (Série A, Série B, Série C, Copa do Brasil), calendar-year seasons, the real Série C 2026 already played with its stages, the season ended with Série C growing to 24 and six up from Série D, its new season's first stage, groups and final", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/my-world`);
      await p.getByTestId("world-setup").waitFor();
      await p.locator('[data-testid="world-country"][data-country="BRA"]').click();
      await p.getByTestId("world-next").click();
      assert.deepEqual(await p.getByTestId("world-league").evaluateAll((els) => els.map((e) => e.dataset.league)), ["BSA", "BSB", "BSC"]);
      await p.locator('[data-testid="world-league"][data-league="BSB"]').click();
      assert.equal(await p.getByTestId("world-club").count(), 20);
      await p.getByTestId("world-club").nth(3).click();
      assert.match(await p.getByTestId("world-summary").innerText(), /in Série B, starting with the \d{4} season\. Your world plays Brazil\.$/);
      await p.getByTestId("world-create").click();
      const world = p.getByTestId("world");
      await world.waitFor();
      const year = Number(await world.getAttribute("data-year"));
      assert.deepEqual(await p.locator('[data-testid="world-tabs"] [role="tab"]').allInnerTexts(), ["Série A", "Série B", "Série C", "Copa do Brasil"]);
      assert.equal(await p.getByTestId("world-season-select").locator("option").first().innerText(), `${year} (this season)`, "a calendar-year season");
      const left = async () => Object.fromEntries(await p.getByTestId("world-left").evaluateAll((els) => els.map((e) => [e.dataset.league, Number(e.dataset.left)])));
      assert.deepEqual(Object.keys(await left()), ["BSA", "BSB", "BSC", "CDB"]);
      assert.equal((await left()).BSC, 0, "the real Série C 2026, played to its final");
      // Série C: its first stage's table and its second stage's two groups of four.
      await p.locator('[data-testid="world-tabs"] [data-league="BSC"]').click();
      assert.deepEqual(await p.getByTestId("world-table-title").allInnerTexts(), ["First stage", "Group A", "Group B"]);
      assert.equal(await p.locator('[data-testid="world-table"] [data-testid="world-row"]').count(), 20);
      assert.deepEqual(await p.getByTestId("world-group-table").evaluateAll((els) => els.map((e) => e.querySelectorAll('[data-testid="world-row"]').length)), [4, 4]);
      for (const code of ["BSA", "BSB", "CDB"]) {
        await p.locator(`[data-testid="world-left"][data-league="${code}"]`).click();
        await p.getByTestId("world-simulate-rest").click();
        await p.locator(`[data-testid="world-left"][data-league="${code}"][data-left="0"]`).waitFor();
      }
      await p.getByTestId("world-end-season").click();
      await p.getByTestId("world-review").waitFor();
      assert.equal(await p.getByTestId("world-review-country").inputValue(), "BRA");
      assert.equal(await p.locator('[data-testid="world-moves"][data-upper="BSA"] li').count(), 8, "four each way");
      assert.equal(await p.locator('[data-testid="world-moves"][data-upper="BSB"] li').count(), 8, "four each way, Série B's two play-off winners among them");
      const lower = await p.locator('[data-testid="world-moves"][data-upper="BSC"]').innerText();
      assert.ok(lower.includes("UP FROM SÉRIE D") && lower.includes("DOWN TO SÉRIE D"), lower);
      assert.equal(await p.locator('[data-testid="world-moves"][data-upper="BSC"] li').count(), 8, "six up from Série D, two down");
      await startWorldSeason(p);
      await p.getByTestId("world-tables").waitFor();
      assert.equal((await left()).BSC, 302, "24 clubs: one round robin's 276 games, the second stage's 24, the final's two legs");
      await p.locator('[data-testid="world-left"][data-league="BSC"]').click();
      assert.deepEqual(await p.getByTestId("world-table-title").allInnerTexts(), ["First stage"]);
      assert.equal(await p.locator('[data-testid="world-table"] [data-testid="world-row"]').count(), 24);
      assert.equal(await p.getByTestId("world-split-note").count(), 1);
      const options = await p.getByTestId("world-fixtures").getByTestId("matchday-select").locator("option").allInnerTexts();
      assert.ok(options.includes("Group A, round 1") && options.includes("Group B, round 6") && options.at(-1) === "Play-off", options.join(", "));
      await p.getByTestId("world-simulate-rest").click();
      await p.locator('[data-testid="world-left"][data-league="BSC"][data-left="0"]').waitFor();
      assert.deepEqual(await p.getByTestId("world-table-title").allInnerTexts(), ["First stage", "Group A", "Group B"]);
      // Last season's Série C: its final classification and its final.
      await p.getByTestId("world-season-select").selectOption(String(year));
      assert.equal(await p.getByTestId("world-table-title").innerText(), "Final classification");
      assert.equal(await p.locator('[data-testid="world-past-table"] [data-testid="world-row"]').count(), 20);
      assert.match(await p.getByTestId("world-past-final").innerText(), /^Play-off final: .+ \d+–\d+/);
      // The Copa do Brasil's Past Winners (issue #270): this world's final on top, then the real history, 2026 back to 1989.
      await p.locator('[data-testid="world-tabs"] [data-league="CDB"]').click();
      await p.getByTestId("world-past-winners").click();
      const cdb = p.locator('[data-testid="world-winners"][data-cup="CDB"]');
      await cdb.waitFor();
      assert.equal(await cdb.getByTestId("past-winners-coming-soon").count(), 0, "a real history now");
      const cdbRows = cdb.getByTestId("past-winners-row");
      assert.equal(await cdbRows.count(), 1 + 38, "the world's final, then every real one");
      assert.deepEqual(await cdbRows.evaluateAll((r) => r.slice(0, 2).map((x) => x.dataset.world ?? "")), ["true", ""]);
      assert.match(await cdbRows.nth(0).innerText(), new RegExp(`${year}[\\s\\S]*My World`, "i"));
      assert.match(await cdbRows.nth(1).innerText(), /2026[\s\S]*Palmeiras[\s\S]*Grêmio/);
      assert.match(await cdbRows.last().innerText(), /1989[\s\S]*Grêmio[\s\S]*Sport/);
      assert.equal(await cdb.locator('[data-place="third"]').count(), 0, "a cup has no third place");
      await p.close();
    });

    await step("My World with Argentina: the Liga Profesional's Apertura and Clausura in two zones with their play-offs and the annual table, the Primera Nacional's zones, final and Reducido, the Copa Argentina, two champions a season in Past Winners", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/my-world`);
      await p.getByTestId("world-setup").waitFor();
      await p.locator('[data-testid="world-country"][data-country="ARG"]').click();
      await p.getByTestId("world-next").click();
      assert.deepEqual(await p.getByTestId("world-league").evaluateAll((els) => els.map((e) => e.dataset.league)), ["ARG", "PN"]);
      await p.locator('[data-testid="world-league"][data-league="ARG"]').click();
      assert.equal(await p.getByTestId("world-club").count(), 30);
      await p.getByTestId("world-club").nth(2).click();
      assert.match(await p.getByTestId("world-summary").innerText(), /in the Liga Profesional, starting with the \d{4} season\. Your world plays Argentina\.$/);
      await p.getByTestId("world-create").click();
      await p.getByTestId("world").waitFor();
      const year = Number(await p.getByTestId("world").getAttribute("data-year"));
      assert.deepEqual(await p.locator('[data-testid="world-tabs"] [role="tab"]').allInnerTexts(), ["Liga Profesional", "Primera Nacional", "Copa Argentina"]);
      assert.equal(await p.getByTestId("world-season-select").locator("option").first().innerText(), `${year} (this season)`, "a calendar-year season");
      const left = async () => Object.fromEntries(await p.getByTestId("world-left").evaluateAll((els) => els.map((e) => [e.dataset.league, Number(e.dataset.left)])));
      assert.deepEqual(Object.keys(await left()), ["ARG", "PN", "CAR"]);
      // The Liga Profesional: the Apertura (played in the sample), the Clausura, the annual table; each zone's table.
      await p.locator('[data-testid="world-tabs"] [data-league="ARG"]').click();
      assert.deepEqual(await p.getByTestId("world-tournaments").locator("button").allInnerTexts(), ["Apertura", "Clausura", "Annual table"]);
      // One zone at a time, as on the league page: the user's club's zone first, the switch for the other.
      const zoneSwitch = p.getByTestId("world-zone-switch").locator("button");
      assert.deepEqual(await zoneSwitch.allInnerTexts(), ["Zone A", "Zone B"]);
      assert.equal(await p.getByTestId("world-table-title").count(), 0, "the switch names the zone");
      const zoneRows = () => p.getByTestId("world-zone-table").evaluateAll((els) => els.map((e) => [...e.querySelectorAll('[data-testid="world-row"]')].map((r) => r.innerText)));
      const mine = await zoneSwitch.evaluateAll((els) => els.findIndex((e) => e.getAttribute("aria-pressed") === "true"));
      const shownFirst = await zoneRows();
      assert.equal(shownFirst.length, 1);
      assert.equal(shownFirst[0].length, 15);
      await zoneSwitch.nth(1 - mine).click();
      assert.equal(await zoneSwitch.nth(1 - mine).getAttribute("aria-pressed"), "true");
      const other = await zoneRows();
      assert.equal(other[0].length, 15);
      assert.notDeepEqual(other[0], shownFirst[0], "the other zone's clubs");
      const options = await p.getByTestId("world-fixtures").getByTestId("matchday-select").locator("option").allInnerTexts();
      assert.equal(options.length, 17, "16 rounds and the play-off");
      // The Apertura's play-off: its round of 16 across the zones, played to its champion.
      await p.getByTestId("world-tournaments").locator('[data-stage="apertura"]').click();
      assert.equal(await p.getByTestId("world-fixtures").getByTestId("matchday-select").inputValue(), "-1");
      assert.match(await p.getByTestId("playoff").innerText(), /Round of 16/i);
      // The champions' card, as the promoted clubs': both tournaments still to be decided.
      assert.match(await p.getByTestId("world-champions").innerText(), new RegExp(`^Liga Profesional ${year} champions`, "i"));
      assert.deepEqual(await p.getByTestId("world-zone-pending").evaluateAll((els) => els.map((e) => e.dataset.stage)), ["apertura", "clausura"]);
      await p.getByTestId("world-simulate-matchday").click();
      await p.locator('[data-testid="world-zone-champion"][data-stage="apertura"]').waitFor();
      assert.match(await p.locator('[data-testid="world-zone-champion"][data-stage="apertura"]').innerText(), /Apertura champion$/);
      assert.deepEqual(await p.getByTestId("world-zone-pending").evaluateAll((els) => els.map((e) => e.dataset.stage)), ["clausura"]);
      assert.match(await p.getByTestId("playoff").innerText(), /wins the Apertura!/);
      await p.getByTestId("world-tournaments").locator('[data-stage="annual"]').click();
      assert.equal(await p.locator('[data-testid="world-annual-table"] [data-testid="world-row"]').count(), 30);
      // The Apertura's champion is in the Libertadores whatever its place: its row in that colour with a trophy, the places passing down (four in all), as on the league page.
      const annualRows = p.locator('[data-testid="world-annual-table"] [data-testid="world-row"]');
      const zonesOf = () => annualRows.evaluateAll((els) => els.map((e) => e.dataset.zone));
      assert.equal(await p.getByTestId("world-qualified-tag").count(), 1);
      assert.equal(await annualRows.filter({ has: p.getByTestId("world-qualified-tag") }).getAttribute("data-zone"), "libertadores");
      const annualZones = await zonesOf();
      assert.equal(annualZones.filter((z) => z === "libertadores").length, 4);
      assert.equal(annualZones.filter((z) => z === "sudamericana").length, 6);
      assert.deepEqual(annualZones.slice(28), ["relegation", "relegation"]);
      assert.match(await p.getByTestId("world-qualified-note").innerText(), /Already in the Copa Libertadores as tournament champion: .+ \(Apertura champion\)/);
      // Rows striped in their place's colour, with the legend, as on the league pages.
      // (The Libertadores' stripe: bg-blue-600's #2563eb, zoneHex in src/components/zones.ts.)
      assert.equal(await annualRows.first().evaluate((r) => getComputedStyle(r).borderLeftColor), "rgb(37, 99, 235)");
      assert.deepEqual(await p.getByTestId("world-zone-legend").locator("li").allInnerTexts(), ["Libertadores", "Sudamericana", "Relegation"]);
      // The Primera Nacional: two zones of 18, the zone winners' final then the Reducido.
      await p.locator('[data-testid="world-tabs"] [data-league="PN"]').click();
      // Its zone switch too: one zone of 18 at a time.
      assert.deepEqual(await p.getByTestId("world-zone-switch").locator("button").allInnerTexts(), ["Zone A", "Zone B"]);
      assert.deepEqual(await p.getByTestId("world-zone-table").evaluateAll((els) => els.map((e) => e.querySelectorAll('[data-testid="world-row"]').length)), [18]);
      await p.getByTestId("world-zone-switch").locator("button").nth(1).click();
      assert.deepEqual(await p.getByTestId("world-zone-table").evaluateAll((els) => els.map((e) => e.querySelectorAll('[data-testid="world-row"]').length)), [18]);
      assert.equal(await p.getByTestId("world-champions").count(), 0, "its promoted clubs' card instead");
      // Its promoted clubs as the other leagues' card: pending until the final and the Reducido are played.
      assert.match(await p.getByTestId("promoted").innerText(), /Promoted to Liga Profesional/i);
      assert.equal(await p.getByTestId("promoted-team").count(), 0);
      for (const code of ["ARG", "PN", "CAR"]) {
        await p.locator(`[data-testid="world-left"][data-league="${code}"]`).click();
        await p.getByTestId("world-simulate-rest").click();
        await p.locator(`[data-testid="world-left"][data-league="${code}"][data-left="0"]`).waitFor();
      }
      await p.locator('[data-testid="world-tabs"] [data-league="PN"]').click();
      assert.equal(await p.getByTestId("world-zone-champion").count(), 0, "the promoted clubs' card");
      assert.deepEqual(await p.getByTestId("promoted-team").evaluateAll((els) => els.map((e) => e.innerText.split("\n").at(-1).trim())), ["Champion", "Play-off winner"]);
      await p.getByTestId("world-end-season").click();
      await p.getByTestId("world-review").waitFor();
      // Two champions in the Liga Profesional (its Apertura and Clausura), the Primera Nacional's, the cup's.
      assert.deepEqual(
        (await p.getByTestId("world-review-champion").allInnerTexts()).map((x) => x.split(":")[0]),
        ["Liga Profesional · Apertura", "Liga Profesional · Clausura", "Primera Nacional"],
      );
      assert.equal(await p.locator('[data-testid="world-review-cup"][data-cup="CAR"]').count(), 1);
      assert.equal(await p.locator('[data-testid="world-moves"][data-upper="ARG"] li').count(), 4, "two each way");
      assert.equal(await p.locator('[data-testid="world-moves"][data-upper="PN"] li').count(), 8, "four each way");
      await startWorldSeason(p);
      await p.getByTestId("world-tables").waitFor();
      assert.deepEqual(await left(), { ARG: 480 + 30, PN: 648 + 22, CAR: 63 }, "a new season: both tournaments, the zones, the play-offs, the cup");
      // Past Winners, in My World only: the Apertura's and the Clausura's champions, no real history yet.
      await p.locator('[data-testid="world-tabs"] [data-league="ARG"]').click();
      await p.getByTestId("world-past-winners").click();
      // The real history is a static file read when the view first opens (issue #179).
      await p.getByTestId("world-winners").waitFor();
      const rows = p.locator('[data-testid="world-winners"] [data-testid="past-winners-row"]');
      assert.equal(await rows.count(), 2);
      assert.match(await rows.nth(0).innerText(), /Clausura/);
      assert.match(await rows.nth(1).innerText(), /Apertura/);
      await p.getByTestId("world-table-view").click();
      // Last season: its tournaments rebuilt, each with its champion.
      await p.getByTestId("world-season-select").selectOption(String(year));
      assert.equal(await p.getByTestId("world-zone-champion").count(), 2);
      await p.close();
      // On the site, the Copa Argentina has no Past Winners page yet (My World's only).
      const site = await browser.newPage();
      await site.goto(`${BASE_URL}/en/copa-argentina`);
      assert.equal(await site.getByTestId("past-winners-tab").count(), 0);
      assert.equal((await site.goto(`${BASE_URL}/en/copa-argentina/past-winners`)).status(), 404);
      await site.close();
    });

    await step("My World, every result your way, as on the league pages (no match previews): typed in, rolled, Simulate matchday, Undo, saved on reload, Reset, Simulate rest of season with the play-off, the games left counting down", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/my-world`);
      await p.locator('[data-testid="world-country"][data-country="ENG"]').click();
      await p.getByTestId("world-next").click();
      await p.locator('[data-testid="world-league"][data-league="EL2"]').click();
      await p.getByTestId("world-club").nth(4).click();
      await p.getByTestId("world-create").click();
      await p.getByTestId("world").waitFor();
      // Opens at the top: the club, and the games left in each league.
      assert.ok((await p.getByTestId("world-club-card").boundingBox()).y < 900, "the club card on screen");
      const leftOf = async (code) => Number(await p.locator(`[data-testid="world-left"][data-league="${code}"]`).getAttribute("data-left"));
      // The fixtures, as on the league pages: the club's league on its current matchday, a score box pair and a dice per game, no match previews or kick-off times.
      const fixtures = p.getByTestId("world-fixtures");
      const round = Number(await fixtures.getByTestId("matchday-select").inputValue());
      const games = fixtures.getByTestId("match-row");
      assert.equal(await games.count(), 12);
      assert.equal(await fixtures.getByTestId("match-dice-button").count(), 12);
      assert.equal(await fixtures.getByTestId("match-preview-link").count(), 0);
      assert.equal(await fixtures.getByTestId("kickoff").count(), 0);
      // The season picker sits on the left of the league's buttons, on one row.
      const pickerBox = await p.getByTestId("world-season-select").boundingBox();
      const buttonBox = await p.getByTestId("world-simulate-matchday").boundingBox();
      assert.ok(Math.abs(pickerBox.y + pickerBox.height / 2 - (buttonBox.y + buttonBox.height / 2)) < 12 && pickerBox.x < buttonBox.x, "the picker on the buttons' row, to their left");
      const playedSum = async () => (await p.locator('[data-testid="world-table"] [data-testid="world-row"] td:nth-child(3)').allInnerTexts()).reduce((n, x) => n + Number(x), 0);
      const start = await playedSum();
      const startLeft = await leftOf("EL2");
      // Games whose two score boxes have a score, once the boxes have caught up with the change (they follow it right after the render).
      const filled = async (expected) => {
        const count = () => games.evaluateAll((rows) => rows.filter((r) => { const boxes = [...r.querySelectorAll("input")]; return boxes.length === 2 && boxes.every((i) => i.value !== ""); }).length);
        for (let i = 0; i < 50 && (await count()) !== expected; i++) await p.waitForTimeout(50);
        return count();
      };
      // A score typed in: the table counts it, one game fewer left.
      await games.nth(0).locator("input").nth(0).fill("3");
      await games.nth(0).locator("input").nth(1).fill("1");
      assert.equal(await playedSum(), start + 2);
      assert.equal(await leftOf("EL2"), startLeft - 1);
      // The dice: a score for that game.
      await games.nth(1).getByTestId("match-dice-button").click();
      assert.equal(await filled(2), 2);
      // Simulate matchday: the rest of it; Undo takes that back.
      await p.getByTestId("world-simulate-matchday").click();
      assert.equal(await filled(12), 12);
      assert.equal(await playedSum(), start + 24);
      assert.equal(await leftOf("EL2"), startLeft - 12);
      await p.getByTestId("world-undo").click();
      assert.equal(await filled(2), 2);
      // Saved: a refresh keeps every score; the fixtures open on the matchday still being played.
      await p.reload();
      await p.getByTestId("world").waitFor();
      assert.equal(await playedSum(), start + 4);
      assert.equal(await fixtures.getByTestId("matchday-select").inputValue(), String(round));
      // Reset: League Two's season as it started (asked first).
      await p.getByTestId("world-reset-league").click();
      await p.getByRole("button", { name: "Reset the league" }).click();
      assert.equal(await playedSum(), start);
      assert.equal(await leftOf("EL2"), startLeft);
      // Simulate rest of season: League Two and its play-off, as on the league page; the promoted clubs; none left there.
      await p.getByTestId("world-simulate-rest").click();
      await fixtures.getByTestId("matchday-select").selectOption("-1");
      assert.equal(await fixtures.getByTestId("playoff-tie").count(), 3);
      assert.equal(await fixtures.getByTestId("playoff-result").count(), 3);
      assert.equal(await p.getByTestId("promoted-team").count(), 4);
      assert.equal(await leftOf("EL2"), 0);
      assert.equal(await p.getByTestId("world-end-season").count(), 0, "the other leagues still to play");
      // A league's games left, tapped: its table and fixtures.
      await p.locator('[data-testid="world-left"][data-league="PL"]').click();
      assert.equal(await p.locator('[data-testid="world-tabs"] [data-league="PL"]').getAttribute("aria-selected"), "true");
      assert.equal(await p.locator('[data-testid="world-table"] [data-testid="world-row"]').count(), 20);
      await p.close();
    });

    await step("unknown league returns 404", async () => {
      const res = await page.goto(`${BASE_URL}/en/not-a-league`);
      assert.equal(res.status(), 404);
    });

    await step("home page (Matchday Hub): localized action links, league picker, simulation and reset, next up, odds, game modes and competitions on phone, tablet and desktop", async () => {
      const expected = {
        en: { h1: "Football. Your way.", start: "Start simulating", cta: "Competitions", tabs: ["Premier League", "La Liga", "Brasileirão"], status: /^After Matchday \d+$/, href: "/en/premier-league", trust: ["Free", "No sign-up", "Saved in your browser"], champion: "Champion" },
        pt: { h1: "Futebol. Do seu jeito.", start: "Simular agora", cta: "Competições", tabs: ["Brasileirão", "Premier League", "La Liga"], status: /^Após a Rodada \d+$/, href: "/pt/brasileirao", trust: ["Grátis", "Sem cadastro", "Salvo no seu navegador"], champion: "Campeão" },
        es: { h1: "Fútbol. A tu manera.", start: "Simular ahora", cta: "Competiciones", tabs: ["La Liga", "Premier League", "Brasileirão"], status: /^Tras la Jornada \d+$/, href: "/es/la-liga", trust: ["Gratis", "Sin registro", "Guardado en tu navegador"], champion: "Campeón" },
      };
      const overflowOf = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      for (const [locale, x] of Object.entries(expected)) {
        for (const width of [360, 390]) {
          const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });
          const p = await ctx.newPage();
          await p.goto(`${BASE_URL}/${locale}`);
          const tag = `${locale} at ${width}px`;
          const hero = p.locator(".kickoff-art");
          await hero.evaluate(img => img.decode());
          assert.equal(await hero.evaluate(img => new URL(img.currentSrc).pathname), "/photos/volley-phone.v1.avif");
          assert.deepEqual(await p.evaluate(() => performance.getEntriesByType("resource")
            .filter(r => r.name.includes("/volley")).map(r => r.initiatorType)), ["link"], tag);
          // Exactly one H1: the headline (two lines), not the header's logo.
          assert.equal(await p.locator("h1").count(), 1, `${tag}: one h1`);
          assert.equal((await p.locator("h1").textContent()).replace(/\.(?=\S)/, ". ").trim(), x.h1, tag);
          assert.equal(await p.locator("header h1").count(), 0, `${tag}: the logo is no heading`);
          assert.equal(await overflowOf(p), 0, `${tag}: no horizontal scroll`);
          const start = p.getByTestId("hero-start");
          assert.equal(await start.getAttribute("href"), "#simulator");
          assert.equal((await start.innerText()).trim(), x.start, tag);
          const title = p.getByTestId("hero-title");
          const box = await title.boundingBox();
          assert.ok(box.x >= 0 && box.x + box.width <= width, `${tag}: h1 inside the viewport`);
          const metrics = await title.evaluate((el) => {
            const cs = getComputedStyle(el);
            return { clipped: el.scrollWidth > el.clientWidth, size: parseFloat(cs.fontSize), lines: Math.round(el.getBoundingClientRect().height / parseFloat(cs.lineHeight)) };
          });
          assert.equal(metrics.clipped, false, `${tag}: h1 not cut off`);
          assert.ok(metrics.size >= 48 && metrics.size <= 60, `${tag}: h1 ${metrics.size}px`);
          assert.ok(metrics.lines === 2, `${tag}: h1 on ${metrics.lines} lines`);
          assert.ok((await p.getByTestId("hero-subtitle").innerText()).length > 40, `${tag}: the lede`);
          const explore = p.getByTestId("hero-explore");
          assert.equal(await explore.getAttribute("href"), "#competitions");
          assert.equal((await explore.innerText()).trim(), x.cta);
          const wb = await explore.boundingBox();
          assert.ok(wb.y + wb.height <= 844, tag);
          assert.equal(await p.getByTestId("hero-open").getAttribute("href"), x.href);
          const trust = await p.locator('[data-testid="hero-trust"] li:visible').allInnerTexts();
          assert.deepEqual(trust.map((t) => t.trim()), x.trust, tag);
          const card = p.getByTestId("hero-card");
          const cb = await card.boundingBox();
          assert.ok(cb.y > wb.y + wb.height && cb.width >= width - 48, `${tag}: the quick simulator is full width`);
          await start.click();
          await p.waitForFunction(() => {
            const rect = document.querySelector("#simulator").getBoundingClientRect();
            return rect.top >= 0 && rect.top < 150;
          });
          assert.ok((await card.getByTestId("hero-picker-trigger").innerText()).includes(x.tabs[0]));
          assert.match((await card.getByTestId("hero-card-status").textContent()).trim(), x.status, tag);
          const rows = card.getByTestId("hero-card-row");
          assert.equal(await rows.count(), 6, tag);
          for (let i = 0; i < 6; i++) {
            const row = rows.nth(i);
            const rb = await row.boundingBox();
            assert.ok(rb.x >= cb.x && rb.x + rb.width <= cb.x + cb.width + 1, `${tag}: row ${i + 1} inside the card`);
            assert.equal((await row.locator("td").first().innerText()).trim(), String(i + 1));
            assert.ok((await row.getByTestId("hero-card-club").innerText()).length > 0);
            assert.match(await row.getByTestId("hero-card-points").innerText(), /^\d+$/);
            assert.match(await row.getByTestId("hero-card-chance").innerText(), /^(<1\s?%|>99\s?%|\d+\s?%)$/, `${tag}: a chance (PT and ES put a space before %)`);
          }
          assert.equal(await card.evaluate((el) => el.scrollWidth > el.clientWidth), false, `${tag}: no horizontal scroll in the card`);
          await ctx.close();
        }
      }
      // No console or page error (a hydration mismatch shows as one) in EN/PT/ES, whatever the visitor's time zone;
      // the kick-off then shows the visitor's own time. The match page's kick-off too.
      const matchHref = await (async () => {
        const p = await browser.newPage();
        await p.goto(`${BASE_URL}/en`);
        const href = await p.locator('[data-testid="home-next-up"] a[href*="/match/"]').first().getAttribute("href");
        await p.close();
        return href;
      })();
      for (const timezoneId of ["UTC", "Asia/Tokyo", "America/Sao_Paulo", "Europe/London"]) {
        const ctx = await browser.newContext({ timezoneId, viewport: { width: 1280, height: 900 } });
        for (const path of ["/en", "/pt", "/es", matchHref]) {
          const p = await ctx.newPage();
          const seen = [];
          p.on("pageerror", (e) => seen.push(e.message));
          p.on("console", (m) => m.type() === "error" && !(m.location().url ?? "").includes("/_vercel/insights/") && seen.push(m.text()));
          await p.goto(`${BASE_URL}${path}`, { waitUntil: "networkidle" });
          assert.deepEqual(seen, [], `${path} in ${timezoneId}: browser errors`);
          if (path === "/en" && timezoneId === "Asia/Tokyo") {
            // "Next up"'s first kick-off in the visitor's own time (Tokyo) after hydration.
            const time = p.getByTestId("home-next-up").getByTestId("match-kickoff").first();
            const tokyo = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tokyo" }).format(new Date(await time.getAttribute("datetime")));
            assert.equal((await time.innerText()).trim(), tokyo, "the visitor's own time after hydration");
          }
          await p.close();
        }
        await ctx.close();
      }
      // Simulate the rest of the season (each tab), reset, the dice: on a desktop.
      const d = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const engine = [];
      d.on("request", (r) => r.resourceType() === "script" && engine.push(r.url()));
      await d.goto(`${BASE_URL}/en`, { waitUntil: "networkidle" });
      assert.equal(await d.locator("h1").count(), 1);
      assert.equal(await overflowOf(d), 0);
      const card = d.getByTestId("hero-card");
      const real = await card.getByTestId("hero-card-club").allInnerTexts();
      const scriptsBefore = engine.length;
      const selectLeague = async (slug) => {
        await card.getByTestId("hero-picker-trigger").click();
        await card.locator(`[data-testid="hero-picker-option"][data-slug="${slug}"]`).click();
        await card.locator(`[data-testid="hero-open"][href="/en/${slug}"]`).waitFor();
      };
      for (const tab of ["premier-league", "la-liga", "brasileirao"]) {
        await selectLeague(tab);
        await card.getByTestId("hero-simulate-rest").click();
        await card.locator('[data-kind="simulated"]').waitFor();
        assert.equal(await card.getByTestId("hero-card-row").count(), 6, tab);
        assert.match(await card.locator("thead").innerText(), /Change/i, tab);
        assert.equal(await card.getByTestId("hero-card-chance").first().locator("svg").count(), 1, `${tab}: the champion's trophy`);
        assert.doesNotMatch(await card.getByTestId("hero-card-body").innerText(), /%/, `${tab}: no percentages after a run`);
        assert.match(await d.getByTestId("hero-announce").innerText(), /^Rest of the season simulated: .+ finish top\.$/);
        assert.equal((await card.getByTestId("hero-card-status").textContent()).trim(), "Simulated season");
        await card.getByTestId("hero-reset").click();
        await card.locator('[data-kind="simulated"]').waitFor({ state: "detached" });
        assert.equal(await card.getByTestId("hero-card-body").getAttribute("data-kind"), null, `${tab}: the real table back`);
      }
      assert.ok(engine.length > scriptsBefore, "the engine loads on the first press, not with the page");
      await selectLeague("premier-league");
      assert.deepEqual(await card.getByTestId("hero-card-club").allInnerTexts(), real, "the real table after a reset");
      await card.getByTestId("hero-picker-trigger").click();
      await d.keyboard.press("Escape");
      await card.getByTestId("hero-picker-panel").waitFor({ state: "hidden" });
      // Desktop: the quick simulator sits below the game modes.
      const [tb, cb] = await Promise.all([d.getByTestId("hero-title").boundingBox(), card.boundingBox()]);
      assert.ok(cb.y > tb.y + tb.height && cb.width > 480, "desktop: room for the table under the hero");
      // The stadium shows the selected fixture and its outcome probabilities.
      assert.ok((await d.getByTestId("next-up-game").count()) >= 9);
      const outcomes = await d.getByTestId("next-up-odds").locator("b").allTextContents();
      assert.equal(outcomes.length, 3);
      for (const value of outcomes) assert.match(value, /^\d+%$/);
      assert.match(await d.locator(".md-open").getAttribute("href"), /^\/en\/premier-league\/match\//);
      assert.equal(await d.getByTestId("home-next-up").getByTestId("match-dice").count(), 0, "no dice in Next up");
      // The biggest movers and the latest odds: real reports, linked.
      assert.ok((await d.getByTestId("mover-row").count()) > 0, "movers");
      assert.equal(await d.getByTestId("movers-report").getAttribute("href"), "/en/premier-league/odds");
      assert.equal(await d.getByTestId("odds-card").count(), 8);
      assert.equal(await d.getByTestId("odds-card").first().getAttribute("href"), "/en/premier-league/odds");
      assert.match(await d.getByTestId("all-reports").innerText(), /^All \d+ league reports$/);
      // Four game cards, the league polls panel and a row for both weekly matchups.
      const [mw, career, fanLeagues, quiz, pollsMode, battlesMode, competitions, oddsSection] = await Promise.all(
        ["home-my-world", "home-career", "home-fan-leagues", "home-quiz", "home-polls-mode", "home-battles-mode", "home-competitions", "home-latest-odds"].map((id) => d.getByTestId(id).boundingBox()),
      );
      assert.ok(mw.x < career.x && career.x < pollsMode.x && mw.y === career.y && career.y === pollsMode.y);
      assert.ok(fanLeagues.x === mw.x && quiz.x === career.x && quiz.y === fanLeagues.y && quiz.y > career.y);
      assert.ok(Math.abs(pollsMode.y + pollsMode.height - quiz.y - quiz.height) < 2);
      assert.ok(battlesMode.y > Math.max(quiz.y + quiz.height, pollsMode.y + pollsMode.height));
      assert.ok(Math.abs(battlesMode.width - (pollsMode.x + pollsMode.width - mw.x)) < 2, "both battles span the row");
      const leagueCard = d.getByTestId("home-polls-mode");
      assert.equal(await leagueCard.getByTestId("home-polls-cta").getAttribute("href"), "/en/polls");
      assert.equal(await leagueCard.locator('a[href*="/head-to-head"]').count(), 0);
      assert.equal(await d.getByTestId("home-fan-leagues-cta").getAttribute("href"), "/en/fan-leagues");
      assert.ok(battlesMode.y + battlesMode.height < cb.y && cb.y < competitions.y && competitions.y < oddsSection.y, "simulator follows the modes before competitions");
      assert.deepEqual(await leagueCard.locator("a").evaluateAll(links => links.map(a => a.getAttribute("href"))), [
        "/en/polls", "/en/polls#" + UNITED_POLL_ID, "/en/polls#premier-league-2026-27-best-fans",
        "/en/polls#bundesliga-2026-27-best-fans", "/en/polls#la-liga-2026-27-best-fans", "/en/polls#brasileirao-2027-best-fans",
      ]);
      assert.equal(await d.getByTestId("home-career-cta").getAttribute("href"), "/en/career");
      assert.match(await d.getByTestId("home-my-world-facts").innerText(), /^\d+ countries · \d+ leagues · \d+ cups · Saved in your browser · No sign-up$/);
      // Every competition: the regions as tabs, Europe's first twelve, the filter.
      const cards = () => d.locator('[data-testid="competition-card"]:visible').count();
      await d.getByTestId("home-competitions").scrollIntoViewIfNeeded();
      await d.getByTestId("competition-card").first().waitFor();
      assert.equal(await cards(), 12);
      await d.locator('[data-testid="region-more"]:visible').click();
      assert.equal(await cards(), 20);
      await d.getByTestId("region-tab").nth(4).click();
      assert.equal(await cards(), 12, "cups and continental: the first twelve");
      // The filter itself ("/" opens the site-wide search now: e2e/site-search.cjs).
      await d.locator("#competition-filter").click();
      assert.equal(await d.evaluate(() => document.activeElement?.id), "competition-filter");
      await d.keyboard.type("brasileirao");
      await d.waitForFunction(() => document.querySelectorAll('[data-testid="competition-card"]').length && [...document.querySelectorAll('[data-testid="competition-card"]')].filter((a) => a.getBoundingClientRect().height > 0).length === 3);
      assert.deepEqual((await d.locator('[data-testid="competition-card"]:visible b').allInnerTexts()).sort(), ["Brasileirão Série A", "Brasileirão Série B", "Brasileirão Série C"]);
      await d.fill("#competition-filter", "");
      // Tablet: one column, the card under the text.
      await d.setViewportSize({ width: 768, height: 1024 });
      const [tb2, cb2] = await Promise.all([d.getByTestId("hero-title").boundingBox(), d.getByTestId("hero-card").boundingBox()]);
      assert.ok(cb2.y > tb2.y + tb2.height, "tablet: the card under the text");
      assert.ok(cb2.x >= 0 && cb2.x + cb2.width <= 768, `tablet: the card in view (${cb2.x}, ${cb2.width})`);
      assert.equal(await overflowOf(d), 0);
      // 320px: no horizontal scroll even there.
      await d.setViewportSize({ width: 320, height: 640 });
      assert.equal(await overflowOf(d), 0, "320px: no horizontal scroll");
      const mobileCover = await d.getByTestId("home-fan-leagues").boundingBox();
      assert.equal(mobileCover.width, (await d.getByTestId("home-game-modes").boundingBox()).width, "Fan Leagues fills its row");
      assert.equal(await d.getByTestId("home-fan-leagues").locator("p").evaluate(el =>
        Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight))), 2, "Fan Leagues caption fits two lines");
      assert.ok((await d.getByTestId("home-career").boundingBox()).y < mobileCover.y && mobileCover.y < (await d.getByTestId("home-quiz").boundingBox()).y, "Fan Leagues is the middle row");
      const mobileBattle = await d.getByTestId("home-battles-mode").boundingBox();
      const mobilePolls = await d.getByTestId("home-polls-mode").boundingBox();
      assert.ok(mobileBattle.y > mobilePolls.y + mobilePolls.height && mobileBattle.width === mobileCover.width);
      assert.equal(await d.getByTestId("hero-title").evaluate((el) => el.scrollWidth > el.clientWidth), false, "320px: h1 not cut off");
      await d.close();
      // Phones: the whole round, then the movers, four odds cards, the regions as <details> (Europe open, six cards), the tab bar.
      const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
      await phone.goto(`${BASE_URL}/en`);
      // The game modes and competitions are drawn once the page has loaded (they're below the fold); the odds cards are in the server HTML (e2e/home-odds.cjs).
      await phone.locator('[data-testid="odds-card"]').first().waitFor();
      await phone.getByTestId("region").first().waitFor();
      // Next up: the whole round on phones too.
      assert.equal(await phone.locator('[data-testid="next-up-game"]:visible').count(), await phone.getByTestId("next-up-game").count());
      assert.equal(await phone.locator('[data-testid="odds-card"]:visible').count(), 4);
      assert.deepEqual(await phone.getByTestId("region").evaluateAll((els) => els.map((e) => e.open)), [true, false, false, false, false]);
      await phone.getByTestId("home-competitions").scrollIntoViewIfNeeded();
      await phone.getByTestId("competition-card").first().waitFor();
      assert.equal(await phone.locator('[data-testid="competition-card"]:visible').count(), 6);
      const bar = phone.getByTestId("tab-bar");
      assert.ok(await bar.isVisible());
      assert.equal(await bar.getByTestId("tab-home").getAttribute("aria-current"), "page");
      assert.deepEqual((await bar.locator("a").allInnerTexts()).map((t) => t.trim()), ["Home", "Leagues", "My World", "Career", "Fan Leagues"]);
      const height = await phone.evaluate(() => document.documentElement.scrollHeight);
      // Keep the existing page budget, with room for the two stacked weekly features.
      const weeklyHeight = (await phone.getByTestId("home-battles-mode").boundingBox()).height;
      assert.ok(weeklyHeight <= 400 && height - weeklyHeight <= 6200, `the phone page is ${height}px including ${weeklyHeight}px of weekly battles`);
      // The footer is never under the tab bar.
      await phone.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const [credits, barBox] = await Promise.all([phone.locator("footer p").last().boundingBox(), bar.boundingBox()]);
      assert.ok(credits.y + credits.height <= barBox.y, "the footer's last line above the tab bar");
      await bar.getByTestId("tab-fanLeagues").tap();
      await phone.waitForURL(`${BASE_URL}/en/fan-leagues`);
      assert.equal(await bar.getByTestId("tab-fanLeagues").getAttribute("aria-current"), "page");
      await phone.getByTestId("mobile-menu-button").tap();
      await phone.getByTestId("mobile-polls").tap();
      await phone.waitForURL(`${BASE_URL}/en/polls`);
      assert.equal(await bar.locator("a[aria-current]").count(), 0);
      const ballots = phone.locator(".fan-polls").getByRole("article");
      const leagueMenu = phone.locator(".poll-menu");
      await leagueMenu.waitFor();
      assert.equal(await leagueMenu.getByRole("button").count(), 4);
      assert.equal(await ballots.getAttribute("id"), UNITED_POLL_ID);
      assert.equal(await phone.locator(".poll-questions").getByRole("button").count(), 2);
      await leagueMenu.getByRole("button", { name: "Bundesliga" }).tap();
      await phone.waitForURL(`${BASE_URL}/en/polls#bundesliga-2026-27-best-fans`);
      assert.equal(await phone.locator(".poll-questions").getByRole("button").count(), 0);
      assert.equal(await ballots.count(), 1);
      assert.equal(await ballots.locator("h2").textContent(), "Which Bundesliga club has the best fans in 2026/27?");
      assert.equal(await ballots.getByRole("radio").count(), 18);
      await phone.getByTestId("mobile-menu-button").tap();
      await phone.getByTestId("mobile-head-to-head").tap();
      await phone.waitForURL(`${BASE_URL}/en/head-to-head`);
      await phone.getByRole("button", { name: /^Players\b/i, pressed: true }).waitFor();
      assert.equal(await phone.locator(".fan-polls").count(), 0);
      await phone.goto(`${BASE_URL}/en/premier-league`);
      assert.equal(await phone.getByTestId("tab-leagues").getAttribute("aria-current"), "page");
      await phone.close();
    });

    await step("EFL Cup: preliminary round from the real draw, no extra time before the final, two-legged semi-finals, Wembley final, chances, EN/PT/ES, phone", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/efl-cup`);
      assert.equal(await p.locator("h1").count(), 1);
      assert.match(await p.locator("h1").innerText(), /EFL Cup Simulator \d{4}\/\d{2}/);
      assert.match(await p.title(), /^EFL Cup Simulator \d{4}\/\d{2} – Predict the Draw and the Final \| FootSimu$/);
      // Its other name in brackets (issue #182: kept where it isn't the same name twice and the description fits).
      assert.match(await p.locator('meta[name="description"]').getAttribute("content"), /^EFL Cup Simulator \(Carabao Cup\) \d{4}\/\d{2}: /);
      assert.equal(await p.locator('link[rel="canonical"]').getAttribute("href"), "https://footsimu.com/en/efl-cup");
      assert.equal(await p.locator('link[rel="alternate"][hreflang="pt"]').getAttribute("href"), "https://footsimu.com/pt/efl-cup");
      assert.equal(await p.locator('link[rel="alternate"][hreflang="es"]').getAttribute("href"), "https://footsimu.com/es/efl-cup");
      const bar = p.locator('[data-testid="round-bar"] button');
      assert.deepEqual(
        (await bar.allInnerTexts()).map((x) => x.split("\n")[0].replace(/\s*✓$/, "").trim()),
        ["Preliminary round", "First Round", "Second Round", "Third Round", "Fourth Round", "Quarter-finals", "Semi-finals", "Final"],
      );
      const ties = p.locator('[data-testid="cup-tie"]');
      assert.equal(await ties.count(), 2, "two preliminary-round ties from the real draw");
      // The first tie was level and went to penalties: shown under the score, decided by it.
      const played = ties.first();
      assert.equal(await played.locator("input").count(), 0, "played ties show the result");
      await played.locator('[data-testid="shootout-line"]').waitFor();
      assert.notEqual(await played.getAttribute("data-winner"), "");
      assert.match(await p.locator('[data-testid="level-rule"]').innerText(), /^No extra time: a game level after 90 minutes goes straight to penalties\.$/);
      assert.match(await p.locator('[data-testid="round-grid"]').innerText(), /CH|L1|L2/, "division tags");
      // A played result can be changed: the result box opens for editing and the new score counts.
      await played.locator('[data-testid="match-row"] button[title="Change this result"]').click();
      const inputs = played.locator('[data-testid="match-row"] input');
      await inputs.nth(0).fill("0");
      await inputs.nth(1).fill("3");
      await played.locator('[data-testid="shootout-line"]').waitFor({ state: "detached" });
      assert.equal(await played.getAttribute("data-winner"), await played.getAttribute("data-away"), "the edited result decides the tie");
      await p.getByRole("button", { name: "Reset" }).click();
      await p.getByRole("button", { name: "Reset predictions" }).click();
      await played.locator('[data-testid="shootout-line"]').waitFor();

      // Down to the final: the semi-finals over two legs on aggregate, the final at Wembley with extra time, a champion.
      await p.getByRole("button", { name: "Simulate to the final" }).click();
      await p.locator('[data-testid="champion-team"]').waitFor();
      assert.ok((await bar.allInnerTexts()).every((x) => x.includes("Complete")));
      await bar.nth(6).click();
      const semis = p.locator('[data-testid="bracket-round"]').nth(1).locator('[data-testid="cup-tie"]');
      assert.equal(await semis.count(), 2);
      assert.deepEqual(await semis.evaluateAll((els) => els.map((e) => e.dataset.legs)), ["2", "2"]);
      assert.equal(await semis.first().locator('[data-testid="cup-aggregate"]').count(), 1, "aggregate shown");
      assert.match(await p.locator('[data-testid="level-rule"]').innerText(), /Two legs, decided on aggregate; level after the second leg: straight to penalties, no extra time\./);
      await bar.nth(7).click();
      assert.match(await p.locator('[data-testid="level-rule"]').innerText(), /^Level after 90 minutes: extra time, then penalties\.$/);
      assert.match(await p.locator('[data-testid="cup-bracket"]').innerText(), /Wembley/);
      const champion = await p.locator('[data-testid="champion"]').innerText();
      assert.match(champion, /EFL Cup \d{4}\/\d{2} winner/);
      assert.match(champion, /Semi-finals: \d+–\d+ on aggregate v /);

      // Chances: win chances add up to about 100%; every round's column from the first open one.
      await p.getByRole("button", { name: "Reset" }).click();
      await p.getByRole("button", { name: "Reset predictions" }).click();
      await p.getByRole("tab", { name: "Chances" }).click();
      await p.locator('[data-testid="cup-chances"]').waitFor({ timeout: 90000 });
      await p.getByRole("button", { name: /Show all/ }).click();
      assert.equal(await p.locator('[data-testid="cup-chance-row"]').count(), 3 + 68 + 11 + 9, "the open preliminary tie's two clubs, the decided tie's winner, and every club still to enter");
      const wins = await p.locator('[data-testid="cup-win-chance"]').allInnerTexts();
      const total = wins.reduce((n, x) => n + (x === "–" ? 0 : x.startsWith("<") ? 0.05 : parseFloat(x)), 0);
      assert.ok(total > 90 && total < 110, `win chances sum to ${total}%`);
      await p.close();

      // PT and ES: their own words, the brand-neutral name with the sponsor as the subtitle only.
      for (const [locale, h1, aka] of [["pt", "Simulador da Copa da Liga Inglesa", "Copa da Liga Inglesa, Carabao Cup"], ["es", "Simulador de la Copa de la Liga de Inglaterra", "Copa de la Liga de Inglaterra, Carabao Cup"]]) {
        const q = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        await q.goto(`${BASE_URL}/${locale}/efl-cup`);
        assert.equal(await q.locator("h1").count(), 1);
        assert.ok((await q.locator("h1").innerText()).startsWith(h1), locale);
        // The sponsor's name, the one the simulator's own doesn't say (issue #182: a description that fits a search result).
        assert.ok((await q.locator('meta[name="description"]').getAttribute("content")).startsWith(`${h1} (Carabao Cup) `), `${locale} (${aka})`);
        assert.equal(await q.locator('link[rel="canonical"]').getAttribute("href"), `https://footsimu.com/${locale}/efl-cup`);
        assert.equal(await q.locator('[data-testid="cup-tie"]').count(), 2);
        await q.close();
      }

      // Phone: no horizontal scroll; the menu lists the cup under England, after the FA Cup.
      const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
      await phone.goto(`${BASE_URL}/en/efl-cup`);
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
      await phone.locator('[data-testid="mobile-menu-button"]').tap();
      // The menu opens on the page's own continent, Europe, with its countries' competitions.
      await phone.locator('[data-testid="mobile-menu"] a', { hasText: "FA Cup" }).waitFor();
      const england = (await phone.locator('[data-testid="mobile-menu"] a').allInnerTexts()).map((x) => x.trim());
      assert.ok(england.indexOf("EFL Cup") === england.indexOf("FA Cup") + 1, england.join(", "));
      assert.equal(await phone.locator('[data-testid="mobile-menu"] a', { hasText: "EFL Cup" }).getAttribute("href"), "/en/efl-cup");
      const sitemap = await fullSitemap(BASE_URL);
      for (const locale of ["en", "pt", "es"]) assert.match(sitemap, new RegExp(`footsimu\\.com/${locale}/efl-cup<`));
      await phone.context().close();
    });

    await step("My World hero: one H1 per language, the badge, the facts counted from the config, and How it works (collapsed); the set-up on the first screen; 390px phone and desktop, no league named; gone once a world is being played", async () => {
      const expected = {
        en: { h1: "My World", badge: "Game mode", how: "How it works", facts: /^(· )?\d+ countries · \d+ leagues · \d+ cups (· )?Saved in your browser · No sign-up$/ },
        pt: { h1: "Meu mundo", badge: "Modo de jogo", how: "Como funciona", facts: /^(· )?\d+ países · \d+ ligas · \d+ copas (· )?Salvo no seu navegador · Sem cadastro$/ },
        es: { h1: "Mi mundo", badge: "Modo de juego", how: "Cómo funciona", facts: /^(· )?\d+ países · \d+ ligas · \d+ copas (· )?Guardado en tu navegador · Sin registro$/ },
      };
      const named = /Premier League|League Two|Bundesliga|La ?Liga|FA Cup|Copa del Rey|DFB/;
      for (const [locale, x] of Object.entries(expected)) {
        for (const phone of [true, false]) {
          const width = phone ? 390 : 1280;
          const ctx = await browser.newContext(phone ? { viewport: { width, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width, height: 900 } });
          const p = await ctx.newPage();
          await p.goto(`${BASE_URL}/${locale}/my-world`);
          const tag = `${locale} ${phone ? "phone" : "desktop"}`;
          assert.equal(await p.locator("h1").count(), 1, tag);
          assert.equal(await p.locator("h1").innerText(), x.h1, tag);
          assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `${tag}: no horizontal scroll`);
          assert.equal((await p.getByTestId("world-hero-badge").textContent()).trim(), x.badge, tag);
          const intro = await p.getByTestId("world-hero-intro").innerText();
          assert.ok(intro.length > 80 && !named.test(intro), `${tag}: the intro names no league: ${intro}`);
          const facts = (await p.getByTestId("world-hero-facts").innerText()).replace(/\s+/g, " ").trim();
          assert.match(facts, x.facts, tag);
          // No "Start your world" button: the set-up is right below.
          assert.equal(await p.getByTestId("world-hero-cta").count(), 0, tag);
          // How it works: collapsed, its four steps in the page (and naming no league).
          const how = p.getByTestId("world-hero-how");
          assert.equal(await how.evaluate((e) => [e.tagName, e.open]).then(([name, open]) => `${name} ${open}`), "DETAILS false", tag);
          assert.equal((await how.locator("h2").textContent()).trim(), x.how, tag);
          assert.equal(await how.getByTestId("world-hero-step").count(), 4, tag);
          assert.ok(!named.test(await how.textContent()), `${tag}: the steps name no league`);
          // The game starts on the first screen: the first country card.
          await p.getByTestId("world-setup").waitFor();
          const first = (await p.getByTestId("world-country").first().boundingBox()).y;
          // (The issue's targets are 430px desktop, 420px EN and 470px ES phones, measured with a shorter intro than
          // today's: today's takes two more lines on a phone, and PT/ES one more on a desktop.)
          const most = phone ? (locale === "en" ? 460 : 485) : locale === "en" ? 430 : 460;
          assert.ok(first <= most, `${tag}: the first country card at ${first}px`);
          await ctx.close();
        }
      }
      // A world being played: the hero goes (it's for visitors yet to start one), as soon as the world is created and on every visit after; its H1 stays for screen readers.
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await p.goto(`${BASE_URL}/en/my-world`);
      await p.getByTestId("world-setup").waitFor();
      assert.ok(await p.getByTestId("world-hero-badge").isVisible(), "the hero before a world");
      await p.locator('[data-testid="world-country"][data-country="ENG"]').click();
      await p.getByTestId("world-next").click();
      await p.locator('[data-testid="world-league"][data-league="EL2"]').click();
      await p.getByTestId("world-club").first().click();
      await p.getByTestId("world-create").click();
      await p.getByTestId("world").waitFor();
      await p.getByTestId("world-hero-badge").waitFor({ state: "hidden" });
      // On a new visit, hidden from the first paint: never drawn, not even before the game loads.
      await p.addInitScript(() => {
        window.__heroShown = false;
        new MutationObserver(() => {
          const badge = document.querySelector('[data-testid="world-hero-badge"]');
          if (badge && badge.getBoundingClientRect().height > 0) window.__heroShown = true;
        }).observe(document, { childList: true, subtree: true, attributes: true });
      });
      await p.reload();
      await p.getByTestId("world").waitFor();
      assert.equal(await p.evaluate(() => window.__heroShown), false, "the hero never shows to a player");
      for (const id of ["world-hero-badge", "world-hero-intro", "world-hero-facts", "world-hero-how"]) assert.equal(await p.getByTestId(id).isVisible(), false, id);
      assert.equal(await p.locator("h1").count(), 1);
      assert.equal(await p.locator("h1").innerText(), expected.en.h1, "the H1 kept for screen readers");
      // The game starts at the top of the page.
      assert.ok((await p.getByTestId("world").boundingBox()).y < 250);
      // Another page doesn't keep the mark; without the world, the hero is back.
      await p.goto(`${BASE_URL}/en`);
      assert.equal(await p.evaluate(() => document.documentElement.hasAttribute("data-world-playing")), false);
      await p.evaluate(() => localStorage.removeItem("footsimu:my-world"));
      await p.goto(`${BASE_URL}/en/my-world`);
      await p.getByTestId("world-setup").waitFor();
      assert.ok(await p.getByTestId("world-hero-badge").isVisible(), "the hero back without a world");
      await p.close();
    });

    await step("prefetching: the footer's competitions and a fixture's clubs wait for intent (pointer, focus, a finger); the matchday's next game's preview is fetched at once; past rounds' odds reports read no live data", async () => {
      const prefetches = (page) => {
        const seen = [];
        page.on("request", (r) => {
          const h = r.headers();
          if (h["next-router-prefetch"] || (r.url().includes("_rsc=") && h.rsc)) seen.push(new URL(r.url()).pathname);
        });
        return seen;
      };
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const seen = prefetches(p);
      await p.goto(`${BASE_URL}/en/premier-league`, { waitUntil: "networkidle" });
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await p.waitForTimeout(1500);
      const footer = await p.locator("footer nav a").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
      assert.ok(footer.length > 40, "the footer still links every competition");
      // The page's own address is linked from the header too (prefetched there, as before).
      assert.deepEqual(footer.filter((href) => href !== "/en/premier-league" && seen.includes(href)), [], "no footer link prefetched on sight");
      const previews = await p.locator('[data-testid="match-preview-link"]').evaluateAll((els) => els.map((e) => e.getAttribute("href")));
      assert.deepEqual(previews.filter((href) => seen.includes(href)), [previews[0]], "only the next game's preview at once");
      await p.locator('footer nav a[href="/en/la-liga"]').hover();
      await p.waitForTimeout(1200);
      assert.ok(seen.includes("/en/la-liga"), "hovering prefetches");
      await p.locator('footer nav a[href="/en/serie-a"]').focus();
      await p.waitForTimeout(1200);
      assert.ok(seen.includes("/en/serie-a"), "keyboard focus prefetches");
      // Real links still: Enter on a focused one navigates.
      await p.keyboard.press("Enter");
      await p.waitForURL("**/en/serie-a");
      await p.close();
      // A past round's report and the latest: both render, the past one from its archive entry.
      const r = await browser.newPage();
      await r.goto(`${BASE_URL}/pt/premier-league/odds`);
      const rounds = await r.locator('[data-testid="odds-archive"] a').evaluateAll((els) => els.map((e) => e.getAttribute("href")));
      assert.ok(rounds.length > 1);
      await r.goto(`${BASE_URL}${rounds.at(-1)}`);
      await r.locator('[data-testid="odds-report"]').waitFor();
      assert.match(await r.locator('[data-testid="odds-table"]').innerText(), /\d+%/);
      await r.close();
    });

    await step("prefetching: a league table's clubs, the chance pages, the odds reports and the other languages wait for intent; the links stay real", async () => {
      const prefetches = (page) => {
        const seen = [];
        page.on("request", (r) => {
          const h = r.headers();
          if (h["next-router-prefetch"] || (r.url().includes("_rsc=") && h.rsc)) seen.push(new URL(r.url()).pathname);
        });
        return seen;
      };
      // Pages built on demand (a club's, a game's, a chance page, an odds report): each prefetch of one not built yet runs a function.
      // (The reports' hub, /en/odds, is built with the site: the header's link to it prefetches as before.)
      const onDemand = (path) => /^\/[a-z]{2}\/[^/]+\/(team|match|chances|odds)(\/|$)/.test(path);
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const seen = prefetches(p);
      await p.goto(`${BASE_URL}/en/premier-league`, { waitUntil: "networkidle" });
      // The whole page through the viewport, a screen at a time: a plain link prefetches as it comes on screen.
      const height = await p.evaluate(() => document.body.scrollHeight);
      for (let y = 0; y <= height; y += 700) {
        await p.evaluate((to) => window.scrollTo(0, to), y);
        await p.waitForTimeout(250);
      }
      await p.waitForTimeout(1500);
      const clubs = await p.locator('[data-testid="standings"] [data-testid="club-link"]').evaluateAll((els) => els.map((e) => e.getAttribute("href")));
      assert.equal(clubs.length, 20, "every club in the table is still a link");
      assert.ok(clubs.every((href) => /^\/en\/premier-league\/team\/[a-z0-9-]+$/.test(href)), "to its own page, a real address");
      const previews = await p.locator('[data-testid="match-preview-link"]').evaluateAll((els) => els.map((e) => e.getAttribute("href")));
      // The one prefetch kept on sight: the matchday's next game's preview.
      assert.deepEqual([...new Set(seen.filter(onDemand))], previews.slice(0, 1), "no club, chance or report page is fetched for showing its link");
      assert.deepEqual(seen.filter((path) => /^\/(pt|es)(\/|$)/.test(path)), [], "nor the page in the other languages");
      // The pointer on a club's name in the table.
      await p.evaluate(() => window.scrollTo(0, 0));
      const club = p.locator('[data-testid="standings"] [data-testid="club-link"]').first();
      await club.scrollIntoViewIfNeeded();
      await club.hover();
      await p.waitForTimeout(1200);
      assert.ok(seen.includes(clubs[0]), "hovering a club prefetches its page");
      assert.ok(!seen.includes(clubs[1]), "and only that one");
      // The latest odds report, when the page links it.
      const odds = p.locator('[data-testid="league-latest-odds"]');
      if (await odds.count()) {
        const href = await odds.getAttribute("href");
        assert.ok(!seen.includes(href));
        await odds.hover();
        await p.waitForTimeout(1200);
        assert.ok(seen.includes(href), "hovering the report's link prefetches it");
      }
      await p.close();
      // Keyboard focus, then Enter: prefetched, and it navigates. (On a page of its own: once Next knows a route's
      // shape from one club's prefetch, another club's needs no request.)
      const k = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const focused = prefetches(k);
      await k.goto(`${BASE_URL}/en/premier-league`, { waitUntil: "networkidle" });
      await k.waitForTimeout(800);
      const second = k.locator('[data-testid="standings"] [data-testid="club-link"]').nth(1);
      await second.focus();
      await k.waitForTimeout(1200);
      assert.deepEqual(focused.filter((path) => path.includes("/team/")), [clubs[1]], "keyboard focus prefetches that club, and only it");
      await k.keyboard.press("Enter");
      await k.waitForURL(`**${clubs[1]}`);
      await k.locator("h1").waitFor();
      await k.close();
      // A phone: a finger on the link is the intent.
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const m = await ctx.newPage();
      const touched = prefetches(m);
      await m.goto(`${BASE_URL}/pt/premier-league`, { waitUntil: "networkidle" });
      await m.waitForTimeout(800);
      const link = m.locator('[data-testid="standings"] [data-testid="club-link"]').first();
      const href = await link.getAttribute("href");
      await link.scrollIntoViewIfNeeded();
      await m.waitForTimeout(800);
      assert.ok(!touched.includes(href), "on screen, not touched: not fetched");
      await link.dispatchEvent("touchstart");
      await m.waitForTimeout(1200);
      assert.ok(touched.includes(href), "a finger on the link prefetches it");
      await link.tap();
      await m.waitForURL(`**${href}`);
      await ctx.close();
    });

    await step("sitemap: every address in three languages; dates say when each last changed, never when the sitemap was built", async () => {
      const started = Date.now();
      // /sitemap.xml is an index of pieces: the site's and one per league. Each stays far below the 4.5 MB a
      // Vercel function may answer with, or it could never be regenerated at run time (as the single 6.5 MB
      // sitemap couldn't), and no game in it is outside the index window (the past 30 days, the next 14).
      const pieces = await sitemapPieces(BASE_URL);
      assert.ok(pieces.length > 10, `${pieces.length} pieces`);
      assert.ok(pieces.some((p) => p.loc === "https://footsimu.com/sitemaps/sitemap/site.xml"), "the site's piece");
      assert.ok(pieces.some((p) => p.loc === "https://footsimu.com/sitemaps/sitemap/premier-league.xml"), "a league's piece");
      for (const p of pieces) {
        assert.ok(Buffer.byteLength(p.text) < 2 * 1024 * 1024, `${p.loc}: ${Buffer.byteLength(p.text)} bytes`);
        assert.match(p.text, /<urlset[^>]*>/, p.loc);
      }
      const xml = pieces.map((p) => p.text).join("\n");
      const day = 86_400_000;
      for (const [, date] of xml.matchAll(/<loc>[^<]*\/match\/[a-z0-9-]+-(\d{4}-\d{2}-\d{2})<\/loc>/g)) {
        const at = Date.parse(`${date}T12:00:00Z`);
        // The index window (src/lib/indexPolicy.ts): 6 days back in the sitemap, 7 ahead, a day's leeway for the local date.
        assert.ok(at >= started - 7 * day && at <= started + 8 * day, `a game of ${date} in the sitemap`);
      }
      const entries = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({ loc: /<loc>([^<]+)<\/loc>/.exec(m[1])[1], lastmod: /<lastmod>([^<]+)<\/lastmod>/.exec(m[1])?.[1] }));
      const path = (e) => new URL(e.loc).pathname;
      const of = (pathname) => entries.find((e) => path(e) === pathname);
      // Under 900 since issue #171 (867 on the sample data: no chance page, no round report), every kind and language
      // together; well above a few hundred (the home leagues' clubs alone are 564).
      assert.ok(entries.length > 600 && entries.length <= 900, `${entries.length} addresses`);
      for (const locale of ["en", "pt", "es"]) {
        for (const page of ["", "/premier-league", "/fa-cup", "/about", "/privacy", "/contact", "/odds", "/quiz", "/premier-league/past-winners", "/premier-league/odds"]) assert.ok(of(`/${locale}${page}`), `/${locale}${page}`);
        assert.ok(entries.filter((e) => path(e).startsWith(`/${locale}/premier-league/team/`) && !path(e).includes("/chances/")).length === 20, `${locale}: the 20 club pages`);
        // No match pages: out of search for now (MATCH_PAGES_INDEXED, src/lib/indexPolicy.ts).
        assert.ok(!entries.some((e) => path(e).startsWith(`/${locale}/premier-league/match/`)), `${locale}: no match pages`);
        // No chance page (a league's races are on its page) and no past round's report (only /odds): issue #171.
        assert.ok(!entries.some((e) => path(e).startsWith(`/${locale}/premier-league/chances/`)), `${locale}: no chance pages`);
        assert.ok(!entries.some((e) => /^\/[a-z]{2}\/premier-league\/odds\/matchday-\d+$/.test(path(e))), `${locale}: no past rounds' reports`);
      }
      // No date where none is known.
      for (const page of ["/en/about", "/en/privacy", "/en/contact", "/en/fa-cup", "/en/premier-league/past-winners"]) assert.equal(of(page).lastmod, undefined, page);
      // A league's pages share its latest result's moment, the same in every language; another league has its own.
      const league = of("/en/premier-league").lastmod;
      assert.ok(league, "the league's latest result");
      assert.ok(Date.parse(league) < started - 60_000, `not the build's time: ${league}`);
      const own = entries.filter((e) => /^\/(en|pt|es)\/premier-league(\/(team|match|chances)\/.+)?$/.test(path(e)));
      assert.ok(own.length > 60, `${own.length} Premier League addresses`);
      // A settled game's page (src/lib/settledMatch.ts: its final score in, kicked off over a week ago, settled on its
      // address's date plus eight days, noon UTC) has left the index window by then: none is listed, so every
      // listed page follows the league.
      const settledAt = (e) => {
        const date = /\/match\/.*-(\d{4}-\d{2}-\d{2})$/.exec(path(e))?.[1];
        return date && Date.parse(`${date}T12:00:00Z`) + 8 * 86_400_000 <= started;
      };
      assert.deepEqual(own.filter(settledAt).map(path), [], "no settled match page in the sitemap");
      assert.deepEqual([...new Set(own.map((e) => e.lastmod))], [league], "its club, match and chance pages, in three languages");
      // Asked for again: the same dates (nothing is stamped "now").
      const again = await fullSitemap(BASE_URL);
      const strip = (text) => text.replace(/<lastmod>[^<]*<\/lastmod>/g, "");
      assert.equal(strip(again), strip(xml));
      const datesOf = (text) => [...text.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
      assert.deepEqual(datesOf(again), datesOf(xml));
      // The quiz changes with the UTC day.
      assert.equal(of("/en/quiz").lastmod.slice(0, 10), new Date().toISOString().slice(0, 10));
    });

    console.log("\nAll e2e checks passed.");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("\n", error);
  process.exit(1);
});
