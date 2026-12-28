// A league page's tabs (issue #257), on a sample build:
// - Every tab's content is in the server HTML, in EN, PT and ES: the table, the fixtures, the projected table with
//   its chart and climber/faller, the round-by-round history, the chance races, the past winners and the Info & FAQ
//   pane (the whole intro, right now, the format, how it works and the FAQ), so crawlers and a page without
//   JavaScript get everything; the FAQ's JSON-LD is unchanged.
// - In the browser one pane shows at a time: each tab shows its own, its hash opens it on load, and the chances
//   chart's metric switch and the table's sort work.
// - The toolbar sticks below the site header. On phones Matches and Table switch
//   without losing scores. Continental competitions keep the draw after reload.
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
        for (const id of ["projected-chart", "projected-movers", "projected-climber", "projected-faller", "projected-history"]) assert.equal(count(html, new RegExp(`data-testid="${id}"`, "g")), 1, `${where}: ${id}`);
        assert.equal(count(html, /data-testid="chance-race"/g), 2, `${where}: the title and relegation races`);
        const winners = pane(html, "winners");
        assert.equal(count(winners, /data-testid="past-winners-row"/g), 10, `${where}: the ten latest seasons (the rest in the browser)`);
        assert.ok(count(winners, /data-testid="past-winners-title"/g) >= 3, `${where}: the most titles`);
        assert.match(winners, new RegExp(`href="(/${lang})?/premier-league/past-winners"[^>]*data-testid="past-winners-all"|data-testid="past-winners-all"[^>]*href="(/${lang})?/premier-league/past-winners"`), `${where}: a link to the full list`);
        const info = pane(html, "info");
        for (const id of ["league-intro", "league-facts", "league-places"]) assert.ok(info.includes(`data-testid="${id}"`), `${where}: ${id} in Info & FAQ`);
        assert.ok(info.includes(FAQ[lang]), `${where}: the FAQ in Info & FAQ`);
        assert.equal(count(html, /"@type":"FAQPage"/g), 1, `${where}: the FAQ's JSON-LD`);
        // Nothing of it left below the simulator.
        assert.equal(count(html, /data-testid="league-facts"/g), 1, `${where}: the facts once`);
        assert.equal(count(html, /data-pane=/g) >= 6, true, `${where}: every pane`);
        // Wide tables show recent form in addition to filters, club search and the legend.
        for (const id of ["league-heading", "zone-filter", "club-filter", "zone-legend", "tiebreakers"]) assert.equal(count(html, new RegExp(`data-testid="${id}"`, "g")), 1, `${where}: ${id}`);
        const table = html.slice(html.indexOf('data-testid="standings"'), html.indexOf("</table>", html.indexOf('data-testid="standings"')));
        assert.equal(count(table, /class="board-form"/g), 20, `${where}: recent form for every club`);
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

    await step("multi-day fixtures align with standings and the projection follows a club across tabs", async () => {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(BASE_URL + "/en/premier-league", { waitUntil: "networkidle" });
      // The sample schedule has only one day. Reproduce a weekend split across three dates.
      await page.locator("#fixtures .fixture-day").first().waitFor();
      await page.locator("#fixtures").evaluate((rail) => {
        const games = rail.querySelectorAll("[data-fixture]");
        for (const n of [5, 9]) games[n].before(rail.querySelector(".fixture-day").cloneNode(true));
      });
      for (const width of [1440, 1024]) {
        await page.setViewportSize({ width, height: 900 });
        const table = await page.getByTestId("standings-card").boundingBox();
        const fixtures = await page.locator("#fixtures > .lp-card").boundingBox();
        assert.ok(Math.abs(table.y - fixtures.y) < 1 && fixtures.x >= table.x + table.width, JSON.stringify({ width, table, fixtures }));
        assert.equal(await page.locator("#fixtures .fixture-day").count(), 3);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }
      await page.locator("#tab-projected").click();
      const focus = page.locator(".projection-focus");
      const trends = page.getByTestId("projected-table").locator(".projection-trend button");
      await trends.nth(2).click();
      assert.equal(await trends.nth(2).getAttribute("aria-pressed"), "true");
      const [id] = await focus.locator("select").selectOption({ index: 3 });
      await focus.locator("input").press("Home");
      assert.equal(await page.getByTestId("projected-round").inputValue(), "0");
      await page.locator("#tab-rounds").click();
      assert.equal(await focus.locator("select").inputValue(), id);
      assert.equal(await page.getByTestId("projected-grid").locator("tbody tr[data-tracked]").count(), 1);
      await page.close();
    });

    await step("the guide searches questions and answers and keeps league details accessible", async () => {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.goto(BASE_URL + "/en/premier-league#info");
      const guide = page.getByTestId("league-info");
      const search = guide.getByRole("searchbox");
      await search.waitFor();
      const questions = guide.locator(".league-faq details");
      const count = await questions.count();
      await search.fill("zzzzzz");
      assert.equal(await questions.count(), 0);
      await search.fill("lÉague");
      assert.ok(await questions.count() > 0);
      await questions.first().locator("summary").click();
      assert.ok(await questions.first().locator("p").isVisible());
      await search.clear();
      assert.equal(await questions.count(), count);
      await guide.getByTestId("competition-now").locator("summary").click();
      assert.ok(await guide.getByTestId("league-intro").isVisible());
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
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

    await step("the table's zone filter and club search; the Matches tab on phones", async () => {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(`${BASE_URL}/en/premier-league`);
      const rows = page.getByTestId("standings-row");
      assert.equal(await rows.count(), 20);
      const filters = page.getByTestId("zone-filter").locator("button");
      await filters.last().click();
      assert.equal(await filters.last().getAttribute("aria-pressed"), "true");
      assert.equal(await rows.count(), 6, "the bottom six");
      await filters.nth(1).click();
      assert.equal(await rows.count(), 6, "Europe: 1st to 6th");
      await filters.first().click();
      await page.getByTestId("club-filter").fill("zzz");
      assert.equal(await rows.count(), 0);
      assert.ok(await page.getByTestId("no-clubs-match").isVisible());
      await page.getByTestId("club-filter").fill("");
      assert.equal(await rows.count(), 20);
      await page.close();
      const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const p = await phone.newPage();
      await p.goto(`${BASE_URL}/en/premier-league`);
      assert.ok(await p.getByTestId("standings").isVisible());
      assert.ok(await p.getByTestId("fixtures").isHidden());
      await p.getByRole("tab", { name: "Matches", exact: true }).click();
      await p.getByTestId("match-row").first().waitFor();
      assert.ok(await p.getByTestId("standings").isHidden());
      assert.equal(new URL(p.url()).hash, "#matches");
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390, "no sideways scroll");
      await phone.close();
    });

    await step("Past Winners: the whole history in the browser, filtered by era, search and a title card", async () => {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(`${BASE_URL}/en/premier-league#winners`);
      const view = page.getByTestId("league-past-winners");
      await view.waitFor({ state: "visible" });
      const rows = view.getByTestId("past-winners-row");
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="league-past-winners"] [data-testid="past-winners-row"]').length > 100);
      const all = await rows.count();
      // No colour of its own for the champion (the owner's ask): a placing looks like the others.
      assert.equal(await view.locator('[data-place="champion"][class*="pitch"], [data-place="champion"][class*="emerald"]').count(), 0);
      const chips = view.getByTestId("past-winners-chip");
      assert.ok((await chips.count()) >= 3, "the eras");
      await chips.nth(1).click();
      const era = await rows.count();
      assert.ok(era > 10 && era < all, `one era: ${era} of ${all}`);
      await view.getByTestId("past-winners-clear").click();
      assert.equal(await rows.count(), all);
      const card = view.getByTestId("past-winners-title").first().locator("button");
      await card.click();
      assert.equal(await card.getAttribute("aria-pressed"), "true");
      const titles = Number(await view.getByTestId("past-winners-title").first().getAttribute("data-titles"));
      assert.ok((await rows.count()) >= titles, "the club's seasons");
      await card.click();
      assert.equal(await rows.count(), all);
      await page.close();
    });

    await step("compare real standings with a prediction, complete the season and undo", async () => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: "dark" });
      await p.goto(BASE_URL + "/en/premier-league", { waitUntil: "networkidle" });
      const standings = () => p.getByTestId("standings-row").allInnerTexts();
      const original = await standings();
      const waitForGames = count => p.waitForFunction(expected =>
        [...document.querySelectorAll('[data-testid="standings-row"]')].reduce((sum, row) => sum + Number(row.cells[2].textContent), 0) === expected * 2, count);
      const played = await p.getByTestId("standings-row").evaluateAll(rows => rows.reduce((sum, row) => sum + Number(row.cells[2].textContent), 0) / 2);
      const controls = p.getByTestId("table-comparison").getByRole("button");
      const game = p.getByTestId("match-row").first();
      assert.ok(await game.getByTestId("match-preview-link").isVisible());
      assert.ok(await game.getByTestId("match-dice-button").isVisible());
      await game.locator("input").first().fill("2");
      await game.locator("input").last().fill("0");
      await waitForGames(played + 1);
      const predicted = await standings();
      assert.notDeepEqual(predicted, original);
      await controls.first().click();
      await waitForGames(played);
      assert.deepEqual(await standings(), original);
      assert.equal(await game.locator("input").first().inputValue(), "2");
      await controls.last().click();
      await waitForGames(played + 1);
      assert.deepEqual(await standings(), predicted);
      await p.getByRole("button", { name: "Simulate rest of season" }).click();
      await waitForGames(380);
      assert.equal(await p.locator(".desk-delta, [data-testid=season-recap]").count(), 0);
      assert.equal(await game.locator("input").first().inputValue(), "2");
      await p.getByRole("button", { name: "Undo" }).click();
      await waitForGames(played + 1);
      assert.deepEqual(await standings(), predicted);
      await p.close();
    });

    await step("continental draws retain all the new pairings and support undo and reload", async () => {
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await p.goto(BASE_URL + "/en/champions-league", { waitUntil: "networkidle" });
      const stages = p.getByTestId("knockout-rounds");
      await stages.getByRole("button", { name: "Knockout play-off" }).click();
      await p.getByRole("button", { name: "Finish league phase" }).click();
      const play = p.getByRole("button", { name: "Simulate knockouts" });
      await play.click();
      const winner = p.getByTestId("champion-team");
      await winner.waitFor();
      assert.match(await p.getByTestId("season-progress").innerText(), /23 \/ 23 ties/);
      await p.getByRole("button", { name: "Undo" }).click();
      await winner.waitFor({ state: "hidden" });
      assert.match(await p.getByTestId("season-progress").innerText(), /0 \/ 23 ties/);
      await play.click();
      const name = await winner.innerText();
      await p.reload({ waitUntil: "networkidle" });
      await stages.getByRole("button", { name: "Final", exact: true }).click();
      assert.equal(await winner.innerText(), name);
      await p.close();
    });

    await step("playoff results remain visible on mobile", async () => {
      const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      for (const [slug, result] of [["mls", "champion-team"], ["championship", "promoted-team"]]) {
        await p.goto(BASE_URL + "/en/" + slug, { waitUntil: "networkidle" });
        await p.getByRole("button", { name: "Simulate rest of season" }).click();
        await p.getByTestId(result).first().waitFor();
        await p.locator(".desk-expand").first().click();
        await p.locator(".desk-stats").waitFor();
        await p.locator("#tab-matches").click();
        await p.getByTestId("fixtures").waitFor();
        await p.locator("#tab-table").click();
        await p.getByTestId(result).first().waitFor();
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
      }
      await p.close();
    });

    await step("the toolbar stays visible on desktop while the title scrolls away", async () => {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(`${BASE_URL}/en/premier-league`);
      const [h1, odds] = await Promise.all([page.locator("h1").boundingBox(), page.getByTestId("league-latest-odds").boundingBox()]);
      assert.ok(odds.y >= h1.y + h1.height && odds.y < h1.y + h1.height + 100, "odds below the title");
      assert.ok(await page.getByTestId("hero-summary").isVisible(), "the summary below the title");
      const bar = await page.locator(".lp-bar").innerText();
      assert.ok(await page.getByTestId("fixtures").getByRole("button", { name: "Simulate matchday" }).isVisible());
      for (const name of ["Rest of season", "Undo", "Reset", "Share"]) assert.ok(bar.includes(name), `${name}, labelled: ${bar}`);
      await page.evaluate(() => window.scrollTo(0, 1200));
      await page.waitForTimeout(200);
      const top = await page.locator(".lp-bar").boundingBox();
      assert.ok(top.y >= 0 && top.y < 80, `the bar stuck under the site header (${top.y})`);
      assert.ok((await page.locator("h1").boundingBox()).y < 0, "the masthead scrolls away");
      await page.evaluate(() => window.scrollTo(0, 0));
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
