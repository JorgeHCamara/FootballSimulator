// "Latest odds across the world" on the home page (issue #247): the cards are in the server HTML, so a visitor
// without JavaScript and a crawler see the real latest reports, not an empty block.
// - 8 cards on /en, /pt and /es, in a browser with JavaScript off and in the raw HTML;
// - each card links to its league's odds report in its own language and carries its league, round, race and %;
// - phones show the first 4 (two by two) and hide the rest, with JavaScript off too;
// - the section is never an empty block: the heading and the link come with at least one card.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/home-odds.cjs

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const LOCALES = ["en", "pt", "es"];
const CARDS = '[data-testid="home-latest-odds"] [data-testid="odds-card"]';

(async () => {
  const browser = await chromium.launch();
  try {
    // The raw HTML, as a crawler gets it.
    for (const lang of LOCALES) {
      const html = await (await fetch(`${BASE_URL}/${lang}`)).text();
      const section = /<section[^>]*data-testid="home-latest-odds"[\s\S]*?<\/section>/.exec(html)?.[0];
      assert.ok(section, `${lang}: the section is in the HTML`);
      assert.equal(section.match(/data-testid="odds-card"/g)?.length ?? 0, 8, `${lang}: 8 cards in the HTML`);
    }
    for (const [name, viewport, visible] of [
      ["desktop", { width: 1280, height: 900 }, 8],
      ["phone", { width: 390, height: 844 }, 4],
    ]) {
      const context = await browser.newContext({ javaScriptEnabled: false, viewport });
      const page = await context.newPage();
      for (const lang of LOCALES) {
        await page.goto(`${BASE_URL}/${lang}`);
        const section = page.getByTestId("home-latest-odds");
        assert.equal(await section.count(), 1, `${name} ${lang}: the section`);
        const cards = page.locator(CARDS);
        assert.equal(await cards.count(), 8, `${name} ${lang}: 8 cards without JavaScript`);
        assert.equal(await page.locator(`${CARDS}:visible`).count(), visible, `${name} ${lang}: ${visible} visible`);
        assert.ok(await section.locator("h2").isVisible(), `${name} ${lang}: the heading`);
        assert.ok(await section.getByTestId("all-reports").isVisible(), `${name} ${lang}: the link to every report`);
        const hrefs = await cards.evaluateAll((els) => els.map((e) => e.getAttribute("href")));
        for (const href of hrefs) assert.match(href, new RegExp(`^/${lang}/[a-z0-9-]+/odds`), `${name} ${lang}: ${href}`);
        for (let i = 0; i < 8; i++) {
          const text = (await cards.nth(i).innerText()).trim();
          assert.ok(text.length > 10, `${name} ${lang}: card ${i} has its league, round, race and percentage (${text})`);
          assert.match(text, /\d+\s?%/, `${name} ${lang}: card ${i} shows a percentage`);
        }
        if (name === "phone") {
          // Two by two.
          const boxes = await page.locator(`${CARDS}:visible`).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().x));
          assert.equal(new Set(boxes.map((x) => Math.round(x))).size, 2, "phone: two columns");
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, "phone: no horizontal scroll");
        }
      }
      await context.close();
    }
    console.log("home-odds e2e: ok");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
