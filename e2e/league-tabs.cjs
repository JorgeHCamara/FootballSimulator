// A league page's tabs (issue #257), on a sample build:
// - Every tab's content is in the server HTML, in EN, PT and ES: the table, the fixtures, the projected table with
//   its chart and climber/faller, the round-by-round history, the chance races, the past winners and the Info & FAQ
//   pane (the whole intro, right now, the format, how it works and the FAQ), so crawlers and a page without
//   JavaScript get everything; the FAQ's JSON-LD is unchanged.
// - In the browser one pane shows at a time: each tab shows its own, its hash opens it on load, and the chances
//   chart's metric switch and the table's sort work.
// - The hero is short: one sentence, the pills beside it on a desktop; desktop views stay within a height budget.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/league-tabs.cjs

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const LANGS = ["en", "pt", "es"];
const FAQ = { en: "Frequently asked questions", pt: "Perguntas frequentes", es: "Preguntas frecuentes" };
// Their accessible names: a tab with a short label (Rounds, Info) is named in full.
const TABS = { en: ["Table", "Projected", "Round by round", "Chances", "Past Winners", "Info & FAQ"] };

const ONLY = process.env.E2E_ONLY;
async function step(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  process.stdout.write(`- ${name} … `);
  await fn();
  console.log("ok");
}

const count = (html, re) => (html.match(re) ?? []).length;
// The markup of the element with this id or data-testid, up to the next pane.
const pane = (html, view) => {
  const start = html.indexOf(`data-pane="${view}"`);
  assert.ok(start > 0, `a ${view} pane`);
  const next = html.indexOf("data-pane=", start + 10);
  return html.slice(start, next > 0 ? next : undefined);
};

(async () => {
  const browser = await chromium.launch();
  try {
    await step("every tab's content is in the server HTML in EN/PT/ES", async () => {
      for (const lang of LANGS) {
        const html = await (await fetch(`${BASE_URL}/${lang}/premier-league`)).text();
        const where = `${lang}/premier-league`;
        assert.equal(count(html, /data-testid="standings-row"/g), 20, `${where}: the table`);
        assert.ok(count(html, /data-testid="match-row"/g) >= 1, `${where}: the fixtures`);
        assert.equal(count(html, /data-testid="projected-row"/g), 20, `${where}: the projected table`);
        for (const id of ["projected-chart", "projected-climber", "projected-faller", "projected-history"]) assert.equal(count(html, new RegExp(`data-testid="${id}"`, "g")), 1, `${where}: ${id}`);
        assert.equal(count(html, /data-testid="chance-race"/g), 2, `${where}: the title and relegation races`);
        const winners = pane(html, "winners");
        assert.equal(count(winners, /data-testid="past-winners-row"/g), 10, `${where}: the ten latest seasons`);
        assert.ok(count(winners, /data-testid="past-winners-title"/g) >= 3, `${where}: the most titles`);
        assert.match(winners, new RegExp(`href="(/${lang})?/premier-league/past-winners"[^>]*data-testid="past-winners-all"|data-testid="past-winners-all"[^>]*href="(/${lang})?/premier-league/past-winners"`), `${where}: a link to the full list`);
        const info = pane(html, "info");
        for (const id of ["league-intro", "league-facts", "league-places"]) assert.ok(info.includes(`data-testid="${id}"`), `${where}: ${id} in Info & FAQ`);
        assert.ok(info.includes(FAQ[lang]), `${where}: the FAQ in Info & FAQ`);
        assert.equal(count(html, /"@type":"FAQPage"/g), 1, `${where}: the FAQ's JSON-LD`);
        // Nothing of it left below the simulator.
        assert.equal(count(html, /data-testid="league-facts"/g), 1, `${where}: the facts once`);
        assert.equal(count(html, /data-pane=/g) >= 6, true, `${where}: every pane`);
      }
    });

    await step("one pane at a time: each tab shows its own, and its hash opens it", async () => {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(`${BASE_URL}/en/premier-league`);
      const shown = (testid) => page.getByTestId(testid).first().isVisible();
      assert.ok(await shown("standings"), "the table by default");
      assert.equal(await shown("league-past-winners"), false);
      assert.equal(await shown("league-info"), false);
      for (const name of TABS.en) assert.equal(await page.getByRole("tab", { name, exact: true }).count(), 1, `a ${name} tab`);
      const checks = [
        ["Projected", "projected-chart", "#projected"],
        ["Chances", "hub-chances", "#chances"],
        ["Past Winners", "league-past-winners", "#winners"],
        ["Info & FAQ", "league-info", "#info"],
      ];
      for (const [name, testid, hash] of checks) {
        await page.getByRole("tab", { name, exact: true }).click();
        await page.getByTestId(testid).waitFor({ state: "visible" });
        assert.equal(await page.getByRole("tab", { name, exact: true }).getAttribute("aria-selected"), "true", `${name} selected`);
        assert.equal(await shown("standings"), false, `${name}: the table hidden`);
        assert.equal(new URL(page.url()).hash, hash, `${name}: the address says ${hash}`);
      }
      // The fixtures rail shows beside the table only.
      assert.equal(await page.getByTestId("match-row").first().isVisible(), false, "no fixtures rail beside Info & FAQ");
      await page.getByRole("tab", { name: "Table", exact: true }).click();
      assert.ok(await page.getByTestId("match-row").first().isVisible(), "the fixtures beside the table");
      for (const [, testid, hash] of checks) {
        await page.goto(`${BASE_URL}/en/premier-league${hash}`);
        await page.getByTestId(testid).waitFor({ state: "visible" });
        assert.equal(await shown("standings"), false, `${hash}: opens on load`);
      }
      await page.close();
    });

    await step("the chances chart switches metric and the table sorts", async () => {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(`${BASE_URL}/en/premier-league#chances`);
      const chart = page.getByTestId("chances-chart");
      await chart.waitFor({ state: "visible" });
      const bars = () => chart.getByTestId("chances-bar").allInnerTexts();
      assert.equal((await bars()).length, 8, "the top eight");
      const title = await bars();
      const metrics = chart.getByTestId("chances-metric");
      assert.equal(await metrics.count(), 3);
      await metrics.nth(1).click();
      assert.equal(await metrics.nth(1).getAttribute("aria-pressed"), "true");
      assert.notDeepEqual(await bars(), title, "relegation shows other clubs");
      const sort = page.getByTestId("chances-sort");
      const firstRow = () => page.locator(".chances-table tbody tr").first().innerText();
      const before = await firstRow();
      const options = await sort.locator("option").evaluateAll((o) => o.map((x) => x.value));
      assert.ok(options.length >= 3, "a few sorts");
      await sort.selectOption(options[options.length - 1]);
      assert.notEqual(await firstRow(), before, "the table sorted");
      await page.close();
    });

    await step("a short hero, the pills beside it on a desktop; each desktop view stays short", async () => {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(`${BASE_URL}/en/premier-league`);
      const hero = await page.getByTestId("hero-intro").evaluate((e) => e.getBoundingClientRect().height);
      assert.ok(hero <= 60, `the lede is at most two lines (${hero}px)`);
      const [h1, odds] = await Promise.all([page.locator("h1").boundingBox(), page.getByTestId("league-latest-odds").boundingBox()]);
      assert.ok(odds.x > h1.x + h1.width - 1 && Math.abs(odds.y - h1.y) < 60, "the pills beside the title");
      const heights = {};
      for (const name of TABS.en) {
        await page.getByRole("tab", { name, exact: true }).click();
        await page.waitForTimeout(150);
        heights[name] = await page.evaluate(() => document.querySelector("main").getBoundingClientRect().height);
      }
      // Before the tabs (uat): 3416 to 4110 px a view, with everything below the simulator on every view.
      for (const [name, h] of Object.entries(heights)) assert.ok(h < 2600, `${name}: ${Math.round(h)}px`);
      console.log(JSON.stringify(Object.fromEntries(Object.entries(heights).map(([k, v]) => [k, Math.round(v)]))));
      await page.close();
    });
  } finally {
    await browser.close();
  }
  console.log("league tabs: ok");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
