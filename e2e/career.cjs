// FootSimu Career (issue #267), on a sample build:
// - /career in EN/PT/ES: one H1, the FAQ with its FAQPage markup, noindex while CAREER_LISTED is off, out of the
//   sitemap and linked from nowhere (the home page, a league page);
// - the clubs' data file: fetched only once a game starts, kept for a year (immutable);
// - a whole career on phones and desktops: set-up, academy offers, the timeline's full tables (a button with
//   aria-expanded, a caption, the player's row marked with a label), the end card with its seed, and a career resumed
//   after a reload;
// - the same seed and the same choices give the same career.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/career.cjs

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

/** Taps a position's spot on the set-up's pitch map (the spot people see; its radio is visually hidden). */
const tapSpot = (page, position) => page.getByTestId("career-pitch").locator("label", { has: page.getByTestId(`career-pos-${position}`) }).click();

/** Plays a career with the given speed and seed, always taking the first option, and returns the end card's text. */
async function playThrough(page, { seed, speed = "express", position = "ST", country = "England" }) {
  await page.goto(`${BASE_URL}/en/career`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId("career-seed").fill(String(seed));
  await tapSpot(page, position);
  await page.getByTestId("career-country").selectOption(country);
  await page.getByTestId(`career-speed-${speed}`).check();
  await page.getByTestId("career-start").click();
  await page.getByTestId("career-decision").waitFor();
  for (let i = 0; i < 60; i++) {
    if (await page.getByTestId("career-end").isVisible()) break;
    const first = page.locator('[data-testid="career-decision"] button').first();
    await first.click();
  }
  await page.getByTestId("career-end").waitFor();
  return page.getByTestId("career-end").innerText();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await step("/career in EN/PT/ES: one H1, FAQ markup, noindex, no dashes in its copy", async () => {
      for (const lang of ["en", "pt", "es"]) {
        const res = await fetch(`${BASE_URL}/${lang}/career`);
        assert.equal(res.status, 200, lang);
        const html = await res.text();
        assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1, `${lang}: one H1`);
        assert.match(html, /<meta name="robots" content="noindex, follow"/, `${lang}: noindex`);
        assert.match(html, /"@type":"FAQPage"/, `${lang}: FAQPage`);
        assert.match(html, new RegExp(`<link rel="canonical" href="[^"]*/${lang}/career"`), `${lang}: canonical`);
        const words = html
          .replace(/<script[\s\S]*?<\/script>/g, " ")
          .replace(/<[^>]+>/g, " ")
          .split(/\s+/)
          .filter(Boolean).length;
        assert.ok(words > 650, `${lang}: ${words} words`);
        assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ""), /[—]/, `${lang}: no em dash`);
      }
    });

    await step("unlisted: not in the sitemap, not linked from the home page or a league page", async () => {
      const sitemap = await (await fetch(`${BASE_URL}/sitemap.xml`)).text();
      const ids = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      let all = sitemap;
      for (const id of ids) if (id.endsWith(".xml")) all += await (await fetch(id.replace(/^https?:\/\/[^/]+/, BASE_URL))).text();
      assert.doesNotMatch(all, /\/career</);
      for (const path of ["/en", "/en/premier-league", "/pt/my-world"]) {
        const html = await (await fetch(`${BASE_URL}${path}`)).text();
        assert.doesNotMatch(html, /href="\/(en|pt|es)\/career"/, path);
      }
    });

    await step("the data file: fetched once a game starts, kept for a year", async () => {
      const page = await browser.newPage();
      const asked = [];
      page.on("request", (r) => r.url().includes("/career/career.") && asked.push(r.url()));
      await page.goto(`${BASE_URL}/en/career`);
      await page.getByTestId("career-setup").waitFor();
      assert.equal(asked.length, 0, "not before the game starts");
      await page.getByTestId("career-start").click();
      await page.getByTestId("career-decision").waitFor();
      assert.equal(asked.length, 1);
      const res = await fetch(asked[0]);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("cache-control"), "public, max-age=31536000, immutable");
      assert.match(await res.text(), /^L\|PL\|Premier League\|England\|gb-eng\|0\|38\|/);
      await page.close();
    });

    await step("a career on a phone: academy offers, a decision, the full table toggle, the player's row, resume after reload", async () => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      await page.goto(`${BASE_URL}/en/career`);
      await page.getByTestId("career-name").fill("Silva");
      await page.getByTestId("career-number").fill("10");
      await page.getByTestId("career-foot-left").check();
      // The pitch map: 12 spots, a radio group, each named in full.
      assert.equal(await page.getByTestId("career-pitch").getByRole("radio").count(), 12);
      await tapSpot(page, "CAM");
      assert.equal(await page.getByRole("radio", { name: "Attacking midfielder" }).isChecked(), true);
      assert.equal(await page.getByTestId("career-position").innerText(), "Attacking midfielder");
      await page.keyboard.press("ArrowRight");
      assert.equal(await page.getByTestId("career-pos-CAM").isChecked(), false, "arrow keys move along the pitch's spots");
      await tapSpot(page, "CAM");
      await page.getByTestId("career-seed").fill("77");
      await page.getByTestId("career-start").click();
      const decision = page.getByTestId("career-decision");
      await decision.waitFor();
      assert.equal(await decision.getAttribute("data-kind"), "academy");
      const header = await page.getByTestId("career-header").innerText();
      assert.match(header, /Silva\s*No\. 10/);
      assert.match(header, /Attacking midfielder · Left-footed · Age 16/);
      assert.equal(await page.getByTestId("career-ovr").innerText(), "50");
      assert.equal(await page.getByTestId("career-value").innerText(), "€100K");
      assert.equal(await page.getByTestId("career-offer").count(), 3);
      assert.match(await page.getByTestId("career-scout").innerText(), /Scouting note/);
      await page.getByTestId("career-offer").nth(2).click();
      await page.getByTestId("career-block").first().waitFor();
      assert.match(await page.getByTestId("career-live").innerText(), /^Ages 16-17 at /);
      const years = page.getByTestId("career-year");
      assert.equal(await years.count(), 2);
      assert.equal(await years.last().getAttribute("aria-pressed"), "true");
      await years.first().click();
      assert.equal(await years.first().getAttribute("aria-pressed"), "true");
      assert.match(await page.locator("[data-history]").innerText(), /Age 16/);
      const toggle = page.getByTestId("career-full-table").first();
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      await toggle.focus();
      await page.keyboard.press("Enter");
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      const table = page.getByTestId("career-table").first();
      await table.waitFor();
      assert.match(await table.locator("caption").innerText(), /, the season at age 16/);
      const headers = (await table.locator("thead th:visible").allInnerTexts()).map((t) => t.trim());
      assert.deepEqual(headers, ["Pos", "Club", "Pts", "GD", "P"]);
      const own = table.getByTestId("career-table-own");
      assert.equal(await own.count(), 1);
      assert.match(await own.innerText(), /You/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no sideways scroll");
      await page.reload();
      await page.getByTestId("career-resume").waitFor();
      page.once("dialog", dialog => dialog.dismiss());
      await page.getByTestId("career-start").click();
      await page.getByTestId("career-resume").click();
      await page.getByTestId("career-block").first().waitFor();
      assert.equal(await page.getByTestId("career-block").count(), 1);
      await context.close();
    });

    await step("a whole career on a desktop, to the end card; the same seed and choices replay it", async () => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const first = await playThrough(page, { seed: 2026 });
      assert.match(first, /Career over/);
      assert.match(first, /Seed 2026/);
      assert.match(first, /Peak OVR\s*\d+/);
      const table = page.getByTestId("career-table");
      await page.getByTestId("career-full-table").first().click();
      const headers = (await table.first().locator("thead th:visible").allInnerTexts()).map((t) => t.trim());
      assert.deepEqual(headers, ["Pos", "Club", "P", "W", "D", "L", "GF", "GA", "GD", "Pts"]);
      const again = await playThrough(page, { seed: 2026 });
      assert.equal(again, first);
      await page.getByTestId("career-play-again").click();
      await page.getByTestId("career-setup").waitFor();
      await page.close();
    });
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
