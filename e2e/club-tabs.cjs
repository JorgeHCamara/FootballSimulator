/*
 * The club page's tabs (issue #254): every tab's content in the server HTML in EN, PT and ES; the tabs (click, arrow
 * keys, the address's hash, links between tabs); the fixture planner, filters and club chips; phones (the first eight
 * cards, then Show all) and pages without JavaScript (every panel, one under the other). Also logs each tab's height at
 * 1440 and 390 px.
 *
 *   FOOTSIMU_SAMPLE_DATA=1 npm run build && FOOTSIMU_SAMPLE_DATA=1 npm run start
 *   BASE_URL=http://localhost:3000 node e2e/club-tabs.cjs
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

const TABS = ["overview", "fixtures", "projections", "honours"];
/** A panel's HTML: from its opening tag to the next panel's (or the end). */
const panelOf = (html, id) => {
  const start = html.indexOf(`id="${id}" role="tabpanel"`);
  if (start < 0) return null;
  const next = TABS.slice(TABS.indexOf(id) + 1).map((x) => html.indexOf(`id="${x}" role="tabpanel"`, start)).find((i) => i > 0);
  return html.slice(start, next ?? undefined);
};

(async () => {
  const league = await (await fetch(`${BASE_URL}/en/premier-league`)).text();
  const club = league.match(/href="(\/en\/premier-league\/team\/[a-z0-9-]+)"/)?.[1];
  assert.ok(club, "a club page link on the league page");

  for (const lang of ["en", "pt", "es"]) {
    await step(`/${lang}: every tab's content is in the server HTML, behind accessible tabs`, async () => {
      const res = await fetch(`${BASE_URL}${club.replace(/^\/en\//, `/${lang}/`)}`);
      assert.equal(res.status, 200);
      const html = await res.text();
      // The tabs: a tablist, four tabs each to its panel and its hash, the first selected.
      assert.equal((html.match(/role="tablist"/g) ?? []).length, 1);
      for (const [i, id] of TABS.entries()) {
        assert.match(html, new RegExp(`<a href="#${id}" id="tab-${id}" role="tab" aria-selected="${i === 0}" aria-controls="${id}"`), `${id}: its tab`);
        assert.match(html, new RegExp(`id="${id}" role="tabpanel" aria-labelledby="tab-${id}"[^>]*class="ctab${i === 0 ? "" : " ctab-off"}"`), `${id}: its panel`);
      }
      // Without JavaScript, every panel shows (the hidden ones' class undone).
      assert.match(html, /<noscript><style>\.ctab-off\{display:block!important\}/);
      const overview = panelOf(html, "overview");
      const fixtures = panelOf(html, "fixtures");
      const projections = panelOf(html, "projections");
      const honours = panelOf(html, "honours");
      // Overview: season chances, finishing position (top places), key games, round by round, the ad slot.
      assert.ok((overview.match(/data-zone="/g) ?? []).length >= 3, "season chances");
      assert.match(overview, /data-testid="club-chances"/);
      assert.match(overview, /data-testid="club-distribution-top"/);
      assert.match(overview, /data-testid="club-next"/);
      assert.match(overview, /data-testid="club-trend"/);
      // Fixtures: the planner, the filters and every card (the cards past the eighth hidden on phones by a class only).
      const cards = (fixtures.match(/data-testid="club-fixture"/g) ?? []).length;
      assert.ok(cards > 8, `fixtures: ${cards} cards`);
      assert.equal((fixtures.match(/class="fx-card fx-more"/g) ?? []).length, cards - 8);
      assert.match(fixtures, /data-testid="club-planner"/);
      assert.match(fixtures, /data-testid="club-filters"/);
      assert.equal((fixtures.match(/class="pk" aria-pressed="false"/g) ?? []).length, cards * 3, "three picks a card");
      // Projections: the round-by-round chart with its toggles, every finishing place, the share card.
      assert.match(projections, /data-testid="club-trend-full"/);
      assert.match(projections, /<input type="checkbox" id="club-trend-full-line-0"[^>]*checked=""/);
      const dist = projections.slice(projections.indexOf('data-testid="club-distribution"'));
      assert.equal((dist.match(/class="dist-n/g) ?? []).length, 20, "1st to 20th");
      assert.match(projections, /data-testid="club-share-card"/);
      // Honours & League: the other clubs (each to its page, filtering the fixtures on a click) and more in the country.
      assert.equal((honours.match(/data-vs="\d+"/g) ?? []).length, 19);
      assert.match(honours, /data-testid="club-more"/);
      // The club name ends the identity block. The table and forecast have their own sections.
      assert.match(html, /class="club-profile"[\s\S]*?<h1>[^<]+<\/h1><\/div>/);
      assert.doesNotMatch(html, /data-testid="club-(summary|subtitle)"/);
    });
  }

  const browser = await chromium.launch();
  try {
    await step("club forecast, next match preview and simulated score reset", async () => {
      const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await p.goto(`${BASE_URL}${club}`);
      const forecast = p.getByTestId("club-distribution-top");
      const places = forecast.locator("button");
      await places.first().click();
      await p.keyboard.press("ArrowRight");
      assert.equal(await places.nth(1).getAttribute("aria-pressed"), "true");
      assert.equal(await forecast.locator("output").innerText(), await places.nth(1).getAttribute("aria-label"));
      const preview = p.getByTestId("club-next-preview");
      assert.equal(await preview.getAttribute("href"), await p.getByTestId("club-next").locator("a.pv").getAttribute("href"));
      await preview.click();
      await p.getByTestId("match-dice").click();
      assert.match(await p.getByTestId("match-dice-result").innerText(), /\d+–\d+/);
      await p.getByRole("button", { name: "Clear simulated score" }).click();
      assert.equal(await p.getByTestId("match-dice-result").innerText(), "");
      assert.ok(await p.getByTestId("match-kickoff").locator("b").isVisible());
      await p.close();
    });

    await step("club trends: inspect rounds and toggle lines in both views", async () => {
      const p = await browser.newPage();
      await p.goto(`${BASE_URL}${club}`);
      for (const id of ["club-trend", "club-trend-full"]) {
        if (id === "club-trend-full") await p.locator("#tab-projections").click();
        const chart = p.getByTestId(id);
        const slider = chart.getByRole("slider");
        const count = await chart.locator("polyline").count();
        await chart.locator("label").first().click();
        await chart.locator("polyline").nth(count - 1).waitFor({ state: "detached" });
        assert.equal(await chart.locator("polyline").count(), count - 1);
        await chart.locator("label").first().click();
        await chart.locator("polyline").nth(count - 1).waitFor();
        const last = await slider.inputValue();
        await slider.evaluate(el => el.scrollIntoView({block: "center", behavior: "instant"}));
        await slider.hover({ position: { x: 2, y: 95 } });
        await p.waitForFunction(id => document.querySelector(`[data-testid="${id}"] input[type="range"]`).value === "0", id, { timeout: 3000 });
        assert.equal(await slider.inputValue(), "0");
        const first = await slider.getAttribute("aria-valuetext");
        await slider.press("ArrowRight");
        assert.equal(await slider.inputValue(), "1");
        assert.notEqual(await slider.getAttribute("aria-valuetext"), first);
        await slider.press("End");
        assert.equal(await slider.inputValue(), last);
      }
      await p.close();
    });

    await step("desktop: tabs by click, arrow keys and Home/End; the hash; links to other tabs", async () => {
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await p.goto(`${BASE_URL}${club}`);
      const visible = async () => (await Promise.all(TABS.map(async (id) => [id, await p.locator(`#${id}`).isVisible()]))).filter(([, v]) => v).map(([id]) => id);
      assert.deepEqual(await visible(), ["overview"]);
      await p.locator("#tab-fixtures").click();
      assert.deepEqual(await visible(), ["fixtures"]);
      assert.equal(await p.locator("#tab-fixtures").getAttribute("aria-selected"), "true");
      assert.match(p.url(), /#fixtures$/);
      await p.keyboard.press("ArrowRight");
      assert.deepEqual(await visible(), ["projections"]);
      assert.equal(await p.evaluate(() => document.activeElement?.id), "tab-projections");
      await p.keyboard.press("End");
      assert.deepEqual(await visible(), ["honours"]);
      await p.keyboard.press("ArrowRight");
      assert.deepEqual(await visible(), ["overview"], "wraps round");
      await p.keyboard.press("End");
      await p.keyboard.press("Home");
      assert.deepEqual(await visible(), ["overview"]);
      // "All 20 places" and "Full honours": to their tabs.
      await p.locator('#overview a[href="#projections"]').first().click();
      assert.deepEqual(await visible(), ["projections"]);
      await p.locator("#tab-overview").click();
      assert.doesNotMatch(p.url(), /#/);
      await p.locator('#overview a[href="#fixtures"]').first().click();
      assert.deepEqual(await visible(), ["fixtures"]);
      // A tab by its address.
      await p.goto(`${BASE_URL}${club}#honours`);
      await p.waitForFunction(() => document.querySelector("#honours")?.checkVisibility());
      assert.deepEqual(await visible(), ["honours"]);
      // Key games: Next up first, then Toughest and Must-win.
      await p.locator("#tab-overview").click();
      const seg = p.locator('[data-testid="club-key-games"] .seg button');
      assert.equal(await seg.first().getAttribute("aria-pressed"), "true");
      assert.ok(await p.getByTestId("club-next").isVisible());
      await seg.nth(1).click();
      assert.ok(await p.getByTestId("club-toughest").isVisible());
      assert.ok(!(await p.getByTestId("club-next").isVisible()));
      // The tabs stay under the header as the page scrolls.
      await p.mouse.wheel(0, 1500);
      await p.waitForTimeout(200);
      const bar = await p.locator(".ctabs-bar").boundingBox();
      assert.ok(bar.y >= 60 && bar.y <= 66, `the tabs under the header (${bar.y})`);
      await p.close();
    });

    await step("fixtures: the planner (picks, projected total, random, reset), filters, sort, search and the club chips", async () => {
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await p.goto(`${BASE_URL}${club}#fixtures`);
      const cards = p.locator('#fixtures [data-testid="club-fixture"]');
      const total = await cards.count();
      const projected = async () => Number((await p.getByTestId("club-projected").innerText()).match(/\d+/)[0]);
      assert.equal(await p.getByTestId("club-picked").innerText(), `0 / ${total}`);
      const before = await projected();
      // A win on every game: the points now plus three a game.
      const points = Number(await p.locator('[data-testid="club-stats"] div:nth-child(2) dd').innerText());
      for (let i = 0; i < total; i++) await cards.nth(i).locator("button.pk").first().click();
      assert.equal(await p.getByTestId("club-picked").innerText(), `${total} / ${total}`);
      assert.equal(await projected(), points + 3 * total);
      // A second tap on a pick undoes it.
      await cards.first().locator("button.pk").first().click();
      assert.equal(await p.getByTestId("club-picked").innerText(), `${total - 1} / ${total}`);
      await p.getByTestId("club-reset").click();
      assert.equal(await projected(), before);
      assert.ok(before >= points && before <= points + 3 * total, `${before} between ${points} and ${points + 3 * total}`);
      await p.getByTestId("club-random").click();
      assert.equal(await p.getByTestId("club-picked").innerText(), `${total} / ${total}`);
      await p.getByTestId("club-reset").click();
      // Home games only.
      const filters = p.getByTestId("club-filters");
      await filters.locator(".seg").first().locator("button").nth(1).click();
      const home = await cards.count();
      assert.ok(home > 0 && home < total);
      assert.equal(await cards.locator(".venue-away").count(), 0);
      await filters.locator(".seg").first().locator("button").first().click();
      // Toughest first: the first card's win chance is the lowest.
      await filters.locator("select").selectOption("hard");
      const wins = (await cards.locator(".fx-win").allInnerTexts()).map((x) => (x.startsWith("<") ? 0 : parseFloat(x)));
      assert.deepEqual(wins, [...wins].sort((a, b) => a - b));
      await filters.locator("select").selectOption("date");
      // An opponent by name.
      const name = await cards.first().locator(".opp-link span.truncate, span.truncate").first().innerText();
      await filters.locator('input[type="search"]').fill(name.slice(0, 4));
      assert.ok((await cards.count()) >= 1);
      for (const n of await cards.locator("span.truncate").allInnerTexts()) assert.ok(n.toLowerCase().includes(name.slice(0, 4).toLowerCase()), n);
      await filters.locator('input[type="search"]').fill("");
      // A club chip in Honours & League: its games, in the Fixtures tab.
      await p.locator("#tab-honours").click();
      const chip = p.locator('#honours [data-vs]').first();
      const chipName = (await chip.evaluate((a) => a.lastChild.textContent)).trim();
      await chip.click();
      assert.ok(await p.locator("#fixtures").isVisible());
      assert.match(await p.getByTestId("club-versus").innerText(), new RegExp(`v ${chipName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
      for (const n of await cards.locator("span.truncate").allInnerTexts()) assert.equal(n, chipName);
      await p.getByTestId("club-versus").locator("button").click();
      assert.equal(await cards.count(), total);
      assert.doesNotMatch(p.url(), /\/team\/[^/]+\/team\//, "stayed on the page");
      await p.close();
    });

    await step("phones: eight cards, then Show all; no sideways scroll on any tab", async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      await p.goto(`${BASE_URL}${club}#fixtures`);
      await p.waitForFunction(() => document.querySelector("#fixtures")?.checkVisibility());
      const cards = p.locator('#fixtures [data-testid="club-fixture"]');
      const total = await cards.count();
      const shown = async () => (await Promise.all((await cards.all()).map((c) => c.isVisible()))).filter(Boolean).length;
      assert.equal(await shown(), 8);
      await p.getByTestId("club-show-all").tap();
      assert.equal(await shown(), total);
      for (const id of TABS) {
        await p.locator(`#tab-${id}`).tap();
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `${id}: no sideways scroll`);
      }
      await ctx.close();
    });

    await step("without JavaScript: every panel, one under the other", async () => {
      const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
      const p = await ctx.newPage();
      await p.goto(`${BASE_URL}${club}`);
      for (const id of TABS) assert.ok(await p.locator(`#${id}`).isVisible(), `${id} visible`);
      assert.ok(await p.getByTestId("club-toughest").isVisible());
      await ctx.close();
    });

    await step("heights: each tab at 1440 and 390 px (for the PR)", async () => {
      const out = [];
      for (const [name, viewport] of [["desktop 1440", { width: 1440, height: 900 }], ["mobile 390", { width: 390, height: 844 }]]) {
        const p = await browser.newPage({ viewport });
        const row = [name];
        for (const id of TABS) {
          // (A fresh load each: from one tab's hash to another's is a same-page navigation.)
          await p.goto("about:blank");
          await p.goto(`${BASE_URL}${club}#${id}`);
          await p.waitForFunction((x) => document.getElementById(x)?.checkVisibility(), id);
          row.push(`${id} ${Math.round(await p.evaluate(() => document.querySelector('[data-testid="club-page"]').getBoundingClientRect().height))}/${await p.evaluate(() => document.documentElement.scrollHeight)}`);
        }
        out.push(row.join(", "));
        await p.close();
      }
      return `ok\n  ${out.join("\n  ")}`;
    });
  } finally {
    await browser.close();
  }
  console.log("club tabs ok");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
