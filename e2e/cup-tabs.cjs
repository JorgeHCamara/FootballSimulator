// A cup page's tabs (issue #258), on a sample build:
// - Every tab's content is in the server HTML, in EN, PT and ES, for the FA Cup and a cup with two-legged ties (the
//   Copa do Brasil): the round stepper and the ties, the chances table (its clubs, waiting for the runs) and the
//   contenders' chart, and the Info & FAQ pane (the whole intro, "right now", how it works and the FAQ); the FAQ's
//   JSON-LD is unchanged and nothing of it is left below the simulator.
// - The masthead shows the title, the desktop summary and a link to the current stage or winner. The toolbar
//   contains tabs (Fixtures, Chances, Past Winners where available, Info & FAQ) and the labelled actions (New draw always there, off
//   until a draw is simulated); stuck under the site header on a desktop.
// - In the browser one pane shows at a time: each tab shows its own, its hash opens it on load (#chances, #winners,
//   #info),
//   the arrow keys move between the tabs, the chances fill in with the chart's switch, and the ties' filter and
//   club search work.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/cup-tabs.cjs

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const LANGS = ["en", "pt", "es"];
const CUPS = ["fa-cup", "copa-do-brasil"];
const FAQ = { en: "Frequently asked questions", pt: "Perguntas frequentes", es: "Preguntas frecuentes" };
const HOW = { en: "How the", pt: "Como funciona", es: "Cómo funciona" };
const TABS = { en: ["Fixtures", "Chances", "Past Winners", "Info & FAQ"], pt: ["Jogos", "Chances", "Campeões", "Info e FAQ"], es: ["Partidos", "Probabilidades", "Campeones", "Info y FAQ"] };

const ONLY = process.env.E2E_ONLY;
async function step(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  process.stdout.write(`- ${name} … `);
  await fn();
  console.log("ok");
}

const count = (html, re) => (html.match(re) ?? []).length;
// The markup of a pane, up to the next one.
const pane = (html, view) => {
  const start = html.indexOf(`data-pane="${view}"`);
  assert.ok(start > 0, `a ${view} pane`);
  const next = html.indexOf("data-pane=", start + 10);
  return html.slice(start, next > 0 ? next : undefined);
};
// What a pane shows: its visible text, once the others are hidden.
const visiblePanes = (p) => p.locator("[data-pane]").evaluateAll((els) => els.filter((e) => e.offsetParent !== null).map((e) => e.dataset.pane));

(async () => {
  const browser = await chromium.launch();
  try {
    await step("every tab's content is in the server HTML in EN/PT/ES (FA Cup and Copa do Brasil)", async () => {
      for (const slug of CUPS) {
        for (const lang of LANGS) {
          const html = await (await fetch(`${BASE_URL}/${lang}/${slug}`)).text();
          const where = `${lang}/${slug}`;
          assert.equal(count(html, /<h1/g), 1, `${where}: one h1`);
          assert.ok(html.includes('data-testid="cup-summary"'), `${where}: the summary line`);
          assert.ok(html.includes('data-testid="cup-pill"'), `${where}: the pill`);
          const fixtures = pane(html, "fixtures");
          assert.ok(fixtures.includes('data-testid="round-bar"'), `${where}: the round stepper`);
          assert.ok(count(fixtures, /data-testid="cup-tie"/g) >= 1, `${where}: the round's ties`);
          const chances = pane(html, "chances");
          assert.ok(chances.includes('data-testid="cup-chances-pending"'), `${where}: the chances table`);
          assert.ok(count(chances, /<tr/g) > 10, `${where}: the clubs still in, in the chances table`);
          assert.ok(chances.includes('data-testid="cup-contenders"'), `${where}: the contenders' chart`);
          const info = pane(html, "info");
          if (slug === "fa-cup") assert.ok(pane(html, "winners").includes('data-testid="cup-past-winners"'), `${where}: the Past Winners pane`);
          for (const id of ["page-intro", "competition-now", "cup-info"]) assert.ok(info.includes(`data-testid="${id}"`), `${where}: ${id} in Info & FAQ`);
          assert.ok(info.includes(FAQ[lang]), `${where}: the FAQ in Info & FAQ`);
          assert.ok(info.includes(HOW[lang]), `${where}: how it works in Info & FAQ`);
          assert.equal(count(html, /"@type":"FAQPage"/g), 1, `${where}: the FAQ's JSON-LD`);
          // Nothing of it left below the simulator.
          assert.equal(count(html, /data-testid="competition-now"/g), 1, `${where}: "right now" once`);
          assert.equal(count(html, new RegExp(`>${FAQ[lang]}<`, "g")), 1, `${where}: the FAQ once (in the markup; the page's RSC payload has it too)`);
        }
      }
    });

    await step("the command bar: the tabs (Past Winners unless the cup has no page), the actions, the pill", async () => {
      let p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      for (const lang of LANGS) {
        await p.goto(`${BASE_URL}/${lang}/fa-cup`);
        const tabs = p.locator('[role="tablist"]').first().locator('[role="tab"]');
        assert.deepEqual((await tabs.allInnerTexts()).map((x) => x.trim()), TABS[lang], lang);
      }
      // The tabs and the actions on one row in every language, at 1024, 1280 and 1440, before and after a simulated draw
      // (New draw shows): with room to spare, as a font a little wider than this browser's must still fit (the review's
      // runner measures these bars up to about 40px wider), so at least 60px are left over here, as on the league page.
      const spare = () =>
        p.evaluate(() => {
          const tabs = document.querySelector('.cup-bar [role="tablist"]');
          const actions = document.querySelector('[data-testid="actions"]');
          const row = actions.parentElement;
          const [t, a] = [tabs.getBoundingClientRect(), actions.getBoundingClientRect()];
          const width = (el) => [...el.children].filter((c) => c.offsetParent !== null).reduce((sum, c) => sum + c.getBoundingClientRect().width, 0);
          const gaps = (el) => Math.max(0, [...el.children].filter((c) => c.offsetParent !== null).length - 1) * parseFloat(getComputedStyle(el).columnGap || "0");
          const pad = (el) => parseFloat(getComputedStyle(el).paddingLeft) + parseFloat(getComputedStyle(el).paddingRight);
          const used = width(tabs) + gaps(tabs) + pad(tabs) + width(actions) + gaps(actions) + parseFloat(getComputedStyle(row).columnGap || "0");
          return { sameRow: Math.abs((t.top + t.height / 2) - (a.top + a.height / 2)) < 2, spare: Math.round(row.clientWidth - used) };
        });
      for (const lang of LANGS) {
        for (const drawn of [false, true]) {
          // A fresh page each time: a draw is saved for the cup, whatever the language, and would carry over.
          await p.close();
          p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
          await p.goto(`${BASE_URL}/${lang}/fa-cup`);
          if (drawn) {
            await p.getByTestId("actions").locator("button").first().click();
            await p.locator('[data-testid="new-draw"]:enabled').waitFor();
          }
          for (const width of [1024, 1280, 1440]) {
            await p.setViewportSize({ width, height: 900 });
            await p.evaluate(async () => { await document.fonts.ready; });
            const row = await spare();
            const where = `${lang} at ${width}${drawn ? " with New draw" : ""}`;
            assert.ok(row.sameRow, `${where}: the tabs and the actions on one row`);
            assert.ok(row.spare >= 60, `${where}: ${row.spare}px to spare`);
          }
        }
      }
      // Named in full where only the icon shows (the last page is Spanish, drawn): New draw, on once a draw is simulated.
      assert.equal(await p.getByTestId("new-draw").getAttribute("aria-label"), "Nuevo sorteo");
      assert.equal(await p.getByTestId("new-draw").isEnabled(), true);
      await p.setViewportSize({ width: 1440, height: 900 });
      await p.goto(`${BASE_URL}/en/fa-cup`);
      // The simulated draw follows the cup across languages after hydration.
      await p.locator('[data-testid="new-draw"]:enabled').waitFor();
      await p.close();
      p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await p.goto(`${BASE_URL}/en/fa-cup`);
      await p.getByTestId("round-bar").waitFor();
      assert.equal(await p.getByTestId("new-draw").isDisabled(), true, "New draw: off until a draw is simulated");
      assert.match(await p.getByTestId("cup-summary").innerText(), /^8 rounds · Single-match ties · Final at Wembley/);
      const status = p.getByTestId("cup-pill");
      assert.equal(await status.getAttribute("aria-label"), "Go to First Round");
      assert.match(await status.innerText(), /104 clubs remaining\s+First Round/i);
      const stages = p.getByTestId("round-bar").getByRole("tab");
      await stages.first().focus();
      await p.keyboard.press("ArrowRight");
      assert.equal(await stages.nth(1).getAttribute("aria-selected"), "true");
      await p.getByTestId("pending-round").waitFor();
      await status.click();
      assert.equal(await stages.first().getAttribute("aria-selected"), "true");
      assert.equal(await p.locator('[data-card="faceoff"]').count(), 40);
      // Desktop: the bar sticks under the site header, its tabs and actions on one row.
      assert.equal(await p.locator(".cup-bar").evaluate((e) => getComputedStyle(e).position), "sticky");
      await p.mouse.wheel(0, 1500);
      await p.waitForFunction(() => document.querySelector(".cup-bar").hasAttribute("data-stuck"));
      const header = await p.locator(".masthead").boundingBox();
      assert.ok(Math.abs((await p.locator(".cup-bar").boundingBox()).y - (header.y + header.height)) < 1, "stuck under the header");
      // The Copa Argentina has no Past Winners page: no tab.
      await p.goto(`${BASE_URL}/en/copa-argentina`);
      assert.deepEqual((await p.locator('[role="tablist"]').first().locator('[role="tab"]').allInnerTexts()).map((x) => x.trim()), ["Fixtures", "Chances", "Info & FAQ"]);
      // The FIFA Intercontinental Cup (#265): no Past Winners page either.
      await p.goto(`${BASE_URL}/en/fifa-intercontinental-cup`);
      assert.deepEqual((await p.locator('[role="tablist"]').first().locator('[role="tab"]').allInnerTexts()).map((x) => x.trim()), ["Fixtures", "Chances", "Info & FAQ"]);
      // The Copa do Brasil: two-legged ties.
      await p.goto(`${BASE_URL}/en/copa-do-brasil`);
      assert.match(await p.getByTestId("cup-summary").innerText(), /Some ties over two legs/);
      await p.close();
    });

    await step("the FIFA Intercontinental Cup: fixed ties by name, PSG waiting in the final, the FIFA menus", async () => {
      for (const [lang, names, winner, fifaGroup] of [
        ["en", ["AAP Cup play-off", "African-Asian-Pacific Cup", "Derby of the Americas"], "Challenger Cup winner", "World"],
        ["pt", ["Play-off da Copa AAP", "Copa África-Ásia-Pacífico", "Dérbi das Américas"], "Vencedor: Copa Challenger", "Mundo"],
        ["es", ["Play-off de la Copa AAP", "Copa África-Asia-Pacífico", "Derbi de las Américas"], "Ganador: Copa Challenger", "Mundo"],
      ]) {
        const html = await (await fetch(`${BASE_URL}/${lang}/fifa-intercontinental-cup`)).text();
        for (const name of names) assert.ok(html.includes(name), `${lang}: ${name}`);
        // The sample's final: PSG (sample name, the real id) against the Challenger Cup's winner, still to come.
        assert.ok(html.includes(winner), `${lang}: ${winner}`);
        assert.ok(!html.includes("—"), `${lang}: no em dash`);
        assert.ok(html.includes(fifaGroup), `${lang}: the menus' ${fifaGroup} group`);
      }
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await p.goto(`${BASE_URL}/en/fifa-intercontinental-cup`);
      // Every round in one bracket, four columns on a desktop.
      assert.equal(await p.getByTestId("bracket-round").count(), 4);
      // The sample as December has it (#269): the play-off and the second round played, the Challenger Cup a real tie to come.
      assert.deepEqual(await p.getByTestId("tie-name").allTextContents(), ["AAP Cup play-off", "Derby of the Americas", "African-Asian-Pacific Cup", "Challenger Cup"]);
      assert.match(await p.getByTestId("fixed-pairing").last().innerText(), /v\s+Challenger Cup winner$/);
      // No division tags (clubs of different countries).
      assert.equal(await p.locator('[data-testid="cup-tie"] .div-tag').count(), 0);
      // The Cups menu: FIFA first, its own column; the Leagues menu: no empty "World".
      await p.getByTestId("menu-cups-button").click();
      assert.equal(await p.locator("#cups-fifa a").innerText(), "FIFA Intercontinental Cup");
      const columns = await p.locator('#menu-cups ul[id^="cups-"]').evaluateAll((lists) => lists.map((l) => l.id));
      assert.equal(columns[0], "cups-fifa", columns.join());
      await p.keyboard.press("Escape");
      await p.getByTestId("menu-leagues-button").click();
      assert.ok(!(await p.getByTestId("menu-continent").allInnerTexts()).some((x) => x.trim() === "World"));
      await p.keyboard.press("Escape");
      // Phones: a "World" row with FIFA's cup.
      await p.setViewportSize({ width: 390, height: 844 });
      await p.goto(`${BASE_URL}/en`);
      await p.getByTestId("mobile-menu-button").click();
      const world = p.getByTestId("mobile-continent").filter({ hasText: "World" });
      await world.getByTestId("mobile-continent-button").click();
      assert.equal(await world.getByRole("link", { name: "FIFA Intercontinental Cup" }).count(), 1);
      await p.close();
      assert.equal((await fetch(`${BASE_URL}/en/fifa-intercontinental-cup/past-winners`)).status, 404);
    });

    await step("one pane at a time: the tabs, their hashes, the arrow keys", async () => {
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await p.goto(`${BASE_URL}/en/fa-cup`);
      assert.deepEqual(await visiblePanes(p), ["fixtures"]);
      await p.getByRole("tab", { name: "Info & FAQ" }).click();
      assert.deepEqual(await visiblePanes(p), ["info"]);
      assert.match(p.url(), /#info$/);
      await p.getByRole("tab", { name: "Fixtures" }).click();
      assert.deepEqual(await visiblePanes(p), ["fixtures"]);
      assert.doesNotMatch(p.url(), /#/);
      // Arrow keys: Fixtures → Chances; End → Info & FAQ; Home → Fixtures.
      await p.getByRole("tab", { name: "Fixtures" }).focus();
      await p.keyboard.press("ArrowRight");
      assert.equal(await p.getByRole("tab", { name: "Chances" }).getAttribute("aria-selected"), "true");
      await p.keyboard.press("End");
      assert.equal(await p.getByRole("tab", { name: "Info & FAQ" }).getAttribute("aria-selected"), "true");
      await p.keyboard.press("Home");
      assert.equal(await p.getByRole("tab", { name: "Fixtures" }).getAttribute("aria-selected"), "true");
      // On load: #info, #winners, #chances (and the chances fill in).
      await p.goto(`${BASE_URL}/en/fa-cup#info`);
      await p.waitForFunction(() => document.querySelector(".sim").dataset.view === "info");
      await p.goto(`${BASE_URL}/en/fa-cup#winners`);
      await p.waitForFunction(() => document.querySelector(".sim").dataset.view === "winners");
      assert.deepEqual(await visiblePanes(p), ["winners"]);
      // Its way back to the simulator.
      await p.getByTestId("cup-back-to-simulator").click();
      await p.waitForFunction(() => document.querySelector(".sim").dataset.view === "fixtures");
      await p.goto(`${BASE_URL}/en/copa-do-brasil#chances`);
      await p.getByTestId("cup-chances").waitFor({ timeout: 90000 });
      assert.deepEqual(await visiblePanes(p), ["chances"]);
      assert.ok((await p.getByTestId("cup-chance-row").count()) >= 10);
      await p.close();
    });

    await step("the chances: the contenders' chart and its switch (Win, Final, QF)", async () => {
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await p.goto(`${BASE_URL}/en/fa-cup#chances`);
      await p.getByTestId("cup-chances").waitFor({ timeout: 90000 });
      const chart = p.getByTestId("cup-contenders");
      assert.deepEqual((await chart.locator("button").allInnerTexts()).map((x) => x.trim()), ["Win", "Final", "QF"]);
      const bars = chart.locator("li");
      assert.equal(await bars.count(), 10);
      const read = () => bars.evaluateAll((els) => els.map((e) => parseFloat(e.lastElementChild.textContent)));
      const win = await read();
      assert.deepEqual(win, [...win].sort((a, b) => b - a), "the most likely winners first");
      await chart.getByRole("button", { name: "QF" }).click();
      const qf = await read();
      assert.ok(qf[0] > win[0], "reaching the quarter-finals is likelier than winning");
      assert.match(await chart.innerText(), /Chance of reaching the quarter-finals/);
      await p.close();
    });

    await step("the fixtures: the ties' filter and the club search", async () => {
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await p.goto(`${BASE_URL}/en/fa-cup`);
      const ties = p.locator('[data-testid="cup-tie"]');
      await ties.first().waitFor();
      const all = await ties.count();
      // A round with ties still to decide.
      const open = p.locator('[data-testid="round-bar"] button').filter({ hasNotText: "Complete" }).filter({ hasNotText: "Draw pending" }).first();
      if (await open.count()) await open.click();
      const inRound = await ties.count();
      const decided = await ties.evaluateAll((els) => els.filter((e) => e.dataset.winner !== "").length);
      assert.match(await p.getByTestId("ties-decided").innerText(), new RegExp(`^${decided} of ${inRound} ties decided$`));
      await p.getByRole("button", { name: "Undecided" }).click();
      assert.equal(await ties.count(), inRound - decided);
      await p.getByRole("button", { name: "All", exact: true }).click();
      assert.equal(await ties.count(), inRound);
      // The search: a club's name, without its accents or case.
      const name = (await ties.first().locator('[data-testid="match-row"] .truncate').first().textContent()).trim();
      await p.getByTestId("tie-search").fill(name.toLowerCase());
      assert.ok((await ties.count()) >= 1 && (await ties.count()) < inRound, `"${name}" finds its tie`);
      await p.getByTestId("tie-search").fill("zzzz");
      assert.equal(await ties.count(), 0);
      await p.getByTestId("no-ties-match").waitFor();
      assert.ok(all > 0);
      await p.close();
    });

    await step("the pill: the winner once the final is decided, to the winner and the road to the final", async () => {
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await p.goto(`${BASE_URL}/en/fa-cup`);
      assert.equal(await p.getByTestId("champion").count(), 0, "no winner block before the final");
      await p.getByRole("button", { name: "Simulate to the final" }).click();
      await p.getByTestId("champion-team").waitFor();
      const club = (await p.getByTestId("champion-team").innerText()).trim();
      assert.match(await p.getByTestId("cup-pill").getAttribute("aria-label"), /^FA Cup \d{4}\/\d{2} winner: .+/);
      assert.match(await p.getByTestId("cup-pill").innerText(), /^FA Cup \d{4}\/\d{2} winner\s+.+/i);
      assert.equal(await p.locator('[data-testid="bracket-tie"][data-path]').count(), 3);
      await p.getByRole("tab", { name: "Info & FAQ" }).click();
      await p.getByTestId("cup-pill").click();
      assert.deepEqual(await visiblePanes(p), ["fixtures"]);
      await p.getByTestId("champion").waitFor();
      assert.match(await p.getByTestId("champion").innerText(), /Road to the final/i);
      assert.ok(club.length > 0);
      assert.equal(await p.locator('[data-testid="bracket-round"][data-outgoing]').count(), 2);
      await p.setViewportSize({ width: 390, height: 844 });
      const selected = p.locator('[data-testid="bracket-round"]:visible');
      assert.equal(await selected.count(), 1);
      assert.match(await selected.locator("h3").innerText(), /^Final/i);
      await p.getByTestId("round-bar").getByRole("tab", { name: /Semi-finals/ }).click();
      assert.equal(await selected.getByTestId("cup-tie").count(), 2);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
      await p.close();
    });

    await step("phones: no sideways scroll in any tab", async () => {
      const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
      for (const slug of CUPS) {
        await p.goto(`${BASE_URL}/es/${slug}`);
        for (const view of ["fixtures", "chances", "winners", "info"]) {
          await p.locator("#tab-" + view).click();
          // A worker can keep the network busy after layout has settled.
          await p.locator("#view-" + view).waitFor();
          if (view === "chances") await p.getByTestId("cup-chances").waitFor({ timeout: 90000 });
          await p.evaluate(async () => { await document.fonts.ready; });
          assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390, `${slug}#${view}`);
        }
      }
      await p.close();
    });
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
