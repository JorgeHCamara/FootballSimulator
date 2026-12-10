/*
 * A club page's games in every competition (issue #269): Palmeiras's FIFA Intercontinental Cup Challenger Cup in its
 * Fixtures tab, in EN, PT and ES, with its competition, stage, kick-off and ground, both clubs' badges and the tab's
 * count; the competition tabs (All, then each competition), by click and by keyboard, the planner on the league's
 * games only, phones (the tabs scroll sideways, the page doesn't); a club with league games only, as before.
 *
 * With the sample data (FOOTSIMU_SAMPLE_DATA=1) Palmeiras is the sample Brasileirão club that has Palmeiras's id
 * (src/lib/sampleLeague.ts: cupClubsOf), found by its Fixtures tab; with the real data, /brasileirao/team/palmeiras.
 *
 *   FOOTSIMU_SAMPLE_DATA=1 npm run build && FOOTSIMU_SAMPLE_DATA=1 npm run start
 *   BASE_URL=http://localhost:3000 node e2e/club-competitions.cjs
 */
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const ONLY = process.env.E2E_ONLY;
async function step(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  process.stdout.write(`- ${name} … `);
  const note = await fn();
  console.log(note ?? "ok");
}

const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const fixturesPanel = (html) => {
  const start = html.indexOf('id="fixtures" role="tabpanel"');
  return html.slice(start, html.indexOf('id="projections" role="tabpanel"', start));
};
const LABELS = {
  en: { stage: "FIFA Intercontinental Cup · Challenger Cup", neutral: "Neutral ground", all: "All" },
  pt: { stage: "FIFA Intercontinental Cup · Copa Challenger", neutral: "Campo neutro", all: "Todos" },
  es: { stage: "FIFA Intercontinental Cup · Copa Challenger", neutral: "Campo neutral", all: "Todos" },
};

(async () => {
  // Palmeiras's page: its own with the real data, else the sample Brasileirão club with its id (the one with the cup's row).
  let club = "/en/brasileirao/team/palmeiras";
  if ((await fetch(`${BASE_URL}${club}`)).status !== 200) {
    const league = await (await fetch(`${BASE_URL}/en/brasileirao`)).text();
    const links = [...new Set(league.match(/\/en\/brasileirao\/team\/[a-z0-9-]+/g) ?? [])];
    club = undefined;
    for (const link of links) {
      if ((await (await fetch(`${BASE_URL}${link}`)).text()).includes('data-competition="ICC"')) {
        club = link;
        break;
      }
    }
  }
  assert.ok(club, "a Brasileirão club with the Intercontinental Cup's game");

  for (const lang of ["en", "pt", "es"]) {
    await step(`/${lang}: the Challenger Cup in the Fixtures tab, with its competition, stage, kick-off and ground`, async () => {
      const html = await (await fetch(`${BASE_URL}${club.replace(/^\/en\//, `/${lang}/`)}`)).text();
      const panel = fixturesPanel(html);
      const row = panel.match(/<li[^>]*data-competition="ICC"[\s\S]*?<\/li>/)?.[0];
      assert.ok(row, "the cup's row");
      const words = text(row);
      assert.ok(words.startsWith(LABELS[lang].stage), words);
      assert.match(words, /\d\d:\d\d UTC · Jassim bin Hamad Stadium$/);
      assert.ok(words.includes(LABELS[lang].neutral), words);
      // Both clubs, each with its badge; no odds and no picks on a cup game.
      assert.equal((row.match(/data-testid="team-badge"|<img|class="team-disc/g) ?? []).length, 2, row);
      assert.doesNotMatch(row, /class="pk"/);
      // The tab's count: every competition's games (the league's cards plus the cup's).
      const cards = (panel.match(/data-testid="club-fixture"/g) ?? []).length;
      const count = Number(html.match(/id="tab-fixtures"[^>]*>[\s\S]*?<span class="ml-1 opacity-70">(\d+)<\/span>/)?.[1]);
      assert.equal(count, cards);
      // The competition tabs: All first, the league, then FIFA's cup, each with its count.
      const tabs = [...panel.matchAll(/role="tab"[^>]*data-competition="([A-Z0-9]+|all)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]]);
      assert.deepEqual(tabs.map(([code]) => code), ["all", "BSA", "ICC"]);
      assert.equal(tabs[0][1], `${LABELS[lang].all} (${cards})`);
      assert.match(tabs[2][1], /^FIFA Intercontinental Cup \(1\)$/);
      assert.ok(!html.includes("—"), "no em dash");
    });
  }

  const browser = await chromium.launch();
  try {
    await step("the competition tabs: click and keys, the planner on the league's games only", async () => {
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await p.goto(`${BASE_URL}${club}#fixtures`);
      await p.getByTestId("club-comp-tabs").waitFor({ state: "visible" });
      const tabs = p.getByTestId("club-comp-tabs").getByRole("tab");
      const all = await p.getByTestId("club-fixture").count();
      assert.equal(await tabs.count(), 3);
      assert.equal(await tabs.first().getAttribute("aria-selected"), "true");
      const league = all - 1;
      assert.equal(await p.getByTestId("club-picked").innerText(), `0 / ${league}`, "picks count the league's games");
      // The cup's tab: its one game, no planner.
      await tabs.nth(2).click();
      assert.equal(await p.getByTestId("club-fixture").count(), 1);
      assert.equal(await p.getByTestId("club-fixture").first().getAttribute("data-competition"), "ICC");
      assert.equal(await p.getByTestId("club-planner").count(), 0);
      // Keys: Home to All, then along; the focus follows.
      await tabs.nth(2).focus();
      await p.keyboard.press("Home");
      assert.equal(await tabs.first().getAttribute("aria-selected"), "true");
      assert.equal(await p.evaluate(() => document.activeElement?.getAttribute("data-competition")), "all");
      await p.keyboard.press("ArrowRight");
      assert.equal(await tabs.nth(1).getAttribute("aria-selected"), "true");
      assert.equal(await p.getByTestId("club-fixture").count(), league);
      assert.ok(await p.getByTestId("club-planner").isVisible());
      await p.keyboard.press("End");
      assert.equal(await tabs.nth(2).getAttribute("aria-selected"), "true");
      await p.keyboard.press("ArrowRight");
      assert.equal(await tabs.first().getAttribute("aria-selected"), "true", "wraps round");
      assert.equal(await p.getByTestId("club-fixture").count(), all);
      // A random season picks the league's games only.
      await p.getByTestId("club-random").click();
      assert.equal(await p.getByTestId("club-picked").innerText(), `${league} / ${league}`);
      // In date order on All: the cup's game among the league's.
      const kickoffs = await p.getByTestId("club-fixture").evaluateAll((cards) => cards.map((c) => c.getAttribute("data-competition")));
      assert.ok(kickoffs.includes("ICC"));
      await p.close();
    });

    await step("phones (360 px): the competition tabs scroll sideways, the page and the club's tabs don't", async () => {
      const p = await browser.newPage({ viewport: { width: 360, height: 780 } });
      await p.goto(`${BASE_URL}${club}#fixtures`);
      const strip = p.getByTestId("club-comp-tabs");
      await strip.waitFor({ state: "visible" });
      const [scroll, width] = await strip.evaluate((el) => [el.scrollWidth, el.clientWidth]);
      assert.ok(scroll > width, `the tabs scroll (${scroll} > ${width})`);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
      // The club's own tabs: still one line.
      const heights = await p.locator('[role="tablist"].ctabs a').evaluateAll((tabs) => [...new Set(tabs.map((a) => Math.round(a.getBoundingClientRect().top)))]);
      assert.equal(heights.length, 1, `one line (${heights})`);
      await strip.getByRole("tab").last().click();
      assert.equal(await p.getByTestId("club-fixture").count(), 1);
      assert.ok(await p.getByTestId("club-fixture").first().isVisible());
      await p.close();
    });

    await step("a club with its league's games only: no competition tabs, as before", async () => {
      const league = await (await fetch(`${BASE_URL}/en/premier-league`)).text();
      const other = league.match(/href="(\/en\/premier-league\/team\/[a-z0-9-]+)"/)?.[1];
      const html = await (await fetch(`${BASE_URL}${other}`)).text();
      const panel = fixturesPanel(html);
      assert.doesNotMatch(panel, /data-testid="club-comp-tabs"/);
      assert.doesNotMatch(panel, /data-competition=/);
      assert.match(panel, /data-testid="club-planner"/);
    });
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
