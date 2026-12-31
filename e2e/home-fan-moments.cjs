// BASE_URL=http://localhost:3000 node e2e/home-fan-moments.cjs
// A sample build with no fan activity should still have five real club links in the HTML.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { fanClub } = require("../src/config/fanLeagues.ts");
const { localCrest } = require("../src/lib/crestImage.ts");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const titles = { en: "Live from Fan Leagues", pt: "Ao vivo nas Fan Leagues", es: "En directo en Fan Leagues" };

async function check(browser, width, javaScriptEnabled) {
  const page = await browser.newPage({ javaScriptEnabled, viewport: { width, height: 900 }, reducedMotion: "reduce" });
  const requests = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path === "/api/fan-leagues" || path.includes("/fan-leagues/club/")) requests.push(path);
  });
  for (const [lang, title] of Object.entries(titles)) {
    const label = `${lang} ${width}px JS=${javaScriptEnabled}`;
    await page.goto(`${BASE_URL}/${lang}`);
    const section = page.getByTestId("home-fan-moments");
    assert.equal(await section.locator("h2").textContent(), title, label);
    await section.scrollIntoViewIfNeeded();
    const cards = section.locator("ol > li > a");
    const items = await cards.evaluateAll(links => links.map(link => {
      const img = link.querySelector("img");
      return {
        href: link.getAttribute("href"), text: link.textContent, icon: !!link.querySelector("svg[data-icon] use"),
        crest: img?.getAttribute("src"), size: img?.width, code: link.querySelector(".team-disc")?.textContent,
        top: Math.round(link.getBoundingClientRect().top), width: link.getBoundingClientRect().width,
      };
    }));
    assert.equal(items.length, 5, label);
    const ids = new Set();
    for (const item of items) {
      const match = new RegExp(`^/${lang}/fan-leagues/club/([0-9]+)\\?rally=(auto|week)$`).exec(item.href);
      assert.ok(match, `${label} rally link: ${item.href}`);
      const { club } = fanClub(match[1]);
      ids.add(club.id);
      assert.ok(item.width && item.icon && item.text.includes(club.shortName), `${label} ${club.shortName}`);
      if (item.code) assert.equal(item.code, club.tla.slice(0, 3), label);
      else assert.equal(item.crest, localCrest(club.crest, item.size) ?? club.crest, label);
    }
    assert.equal(ids.size, 5, `${label} unique clubs`);
    const list = section.locator("ol");
    if (width === 390) {
      assert.ok(await list.evaluate(el => el.scrollWidth > el.clientWidth &&
        getComputedStyle(el).scrollSnapType.startsWith("x") &&
        getComputedStyle(el.firstElementChild).scrollSnapAlign !== "none"), `${label} scroll snapping`);
      await cards.last().scrollIntoViewIfNeeded();
    } else {
      assert.equal(new Set(items.map(item => item.top)).size, 1, `${label} one row`);
      assert.ok(await list.evaluate(el => el.scrollWidth <= el.clientWidth), `${label} all five fit`);
    }
    const last = await cards.last().boundingBox();
    assert.ok(last.x >= 0 && last.x + last.width <= width, `${label} last club reachable`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} no page overflow`);
    // Give Next time to schedule viewport prefetches without hovering, focusing or tapping a club.
    if (javaScriptEnabled) await page.waitForTimeout(1000);
    assert.deepEqual(requests, [], `${label} no private state requests or automatic rally prefetch`);
  }
  await page.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await check(browser, 1280, false);
    await check(browser, 390, false);
    await check(browser, 390, true);
    console.log("home-fan-moments e2e: ok");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
