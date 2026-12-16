// A league page's intro and the links it no longer gives to noindex pages (#225), on a sample build:
// - Every league of one table has a short intro under its title (one block, with what to do here after the generated
//   text: issue #232), in the server HTML, in EN, PT and ES, with no dash
//   as punctuation; a league of another format (MLS, a continental competition, a cup) has none.
// - The title row carries a one-line summary instead (who leads, the gap and the games left: the approved mockup,
//   issue #257) and the Info & FAQ tab the whole text, in full, with no toggle; nothing moves once the page is
//   interactive. Argentina's season of tournaments keeps the old header and toggle.
// - The fixtures list links a match page only in the next round; the chances table and the races link the club's page,
//   never its chance pages, with one in-page link to the races; a club page links only its next game.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/league-intro.cjs

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const LANGS = ["en", "pt", "es"];
const WITH_INTRO = [
  "premier-league", "championship", "league-one", "league-two", "la-liga", "bundesliga", "2-bundesliga", "serie-a", "serie-b", "ligue-1", "ligue-2",
  "primeira-liga", "eredivisie", "super-lig", "belgian-pro-league", "brasileirao", "brasileirao-serie-b", "chile-primera-division", "j1-league", "saudi-pro-league",
];
const WITHOUT_INTRO = ["mls", "champions-league", "copa-libertadores", "liga-mx", "scottish-premiership", "segunda-division", "argentina-primera-division"];
const READ_MORE = { en: "Read more", pt: "Ler mais", es: "Leer más" };

const ONLY = process.env.E2E_ONLY;
async function step(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  process.stdout.write(`- ${name} … `);
  await fn();
  console.log("ok");
}

const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const introOf = (html) => {
  const m = html.match(/<div [^>]*data-testid="league-intro"[^>]*><p[^>]*>([\s\S]*?)<\/p>/);
  return m ? text(m[1]) : null;
};

(async () => {
  const browser = await chromium.launch();
  try {
    await step("every league of one table has an intro in the HTML in EN/PT/ES, no dashes; other formats have none", async () => {
      for (const slug of WITH_INTRO) {
        const seen = new Set();
        for (const lang of LANGS) {
          const html = await (await fetch(`${BASE_URL}/${lang}/${slug}`)).text();
          const intro = introOf(html);
          assert.ok(intro, `${lang}/${slug}: an intro`);
          assert.doesNotMatch(intro, /[–—]/, `${lang}/${slug}: no dash as punctuation`);
          const words = intro.split(" ").length;
          assert.ok(words >= 12 && words <= 90, `${lang}/${slug}: ${words} words`);
          seen.add(intro);
        }
        assert.equal(seen.size, 3, `${slug}: a text per language`);
      }
      for (const slug of WITHOUT_INTRO) {
        const html = await (await fetch(`${BASE_URL}/en/${slug}`)).text();
        assert.equal(introOf(html), null, `${slug}: no intro`);
      }
    });

    await step("one intro block (issue #232): generated text then what to do here, no repeated sentence; a summary in the title row (issue #257)", async () => {
      const ACTION = { en: /Type your own scores or simulate the remaining matches/, pt: /Digite seus placares ou simule os jogos restantes/, es: /Escribe tus marcadores o simula los partidos restantes/ };
      const REPEATED = { en: /predict the rest of the/, pt: /prever o resto da temporada/, es: /predecir el resto de la temporada/ };
      const summaryOf = (html) => text(html.match(/data-testid="hero-summary"[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? "");
      for (const lang of LANGS) {
        const html = await (await fetch(`${BASE_URL}/${lang}/premier-league`)).text();
        const intro = introOf(html);
        assert.match(intro, ACTION[lang], `${lang}: the generated intro, then what to do here, in one block`);
        assert.doesNotMatch(intro, REPEATED[lang], `${lang}: the "predict the rest" sentence isn't repeated`);
        assert.equal((html.match(/data-testid="league-intro"/g) ?? []).length, 1, `${lang}: one intro block`);
        const summary = summaryOf(html);
        assert.match(summary, /\d+/, `${lang}: the title row's summary (${summary})`);
        assert.doesNotMatch(summary, /[{}]|undefined|NaN/, `${lang}: filled in`);
        for (const slug of ["premier-league", "mls"]) {
          const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
          await page.goto(`${BASE_URL}/${lang}/${slug}`);
          // The title block has no toggle any more: the whole intro is in the Info & FAQ tab.
          const title = page.locator("main header").filter({ has: page.locator("h1") }).first();
          assert.equal(await page.locator('[data-testid="league-intro"], [data-testid="page-intro"]').count(), 1, `${lang}/${slug}: one intro block`);
          assert.equal(await title.locator("button[aria-controls][aria-expanded]").count(), 0, `${lang}/${slug}: no toggle in the title block`);
          assert.equal(await page.getByTestId("hero-intro").count(), 0, `${lang}/${slug}: no lede under the title (the mockup)`);
          await page.close();
        }
      }
      // A league with no generated intro keeps its own text, in the Info & FAQ tab.
      const mls = await (await fetch(`${BASE_URL}/en/mls`)).text();
      assert.equal(introOf(mls), null);
      assert.match(text(mls.match(/data-testid="page-intro"[^>]*><p[^>]*>([\s\S]*?)<\/p>/)[1]), /^Use the MLS Simulator to predict the rest of the/);
      // A season of several tournaments (Argentina) keeps the old header: its intro under the title with the toggle.
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.goto(`${BASE_URL}/en/argentina-primera-division`);
      assert.equal(await page.getByTestId("hero-intro").count(), 0);
      assert.equal(await page.locator("main header").filter({ has: page.locator("h1") }).first().getByRole("button", { name: READ_MORE.en }).count(), 1);
      await page.close();
    });

    await step("the whole intro is in the Info & FAQ tab, in full on a phone and a desktop; the page doesn't move when it becomes interactive", async () => {
      for (const lang of LANGS) {
        for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
          const page = await browser.newPage({ viewport });
          await page.goto(`${BASE_URL}/${lang}/premier-league`, { waitUntil: "domcontentloaded" });
          const barTop = () => page.locator(".sim-bar").evaluate((e) => Math.round(e.getBoundingClientRect().top + scrollY));
          await page.locator(".sim-bar").waitFor();
          const before = await barTop();
          await page.waitForLoadState("networkidle");
          await page.waitForTimeout(500);
          assert.ok(Math.abs((await barTop()) - before) <= 1, `${lang}/${viewport.width}: the simulator's bar doesn't shift (${before} to ${await barTop()})`);
          const box = page.getByTestId("league-intro");
          assert.equal(await box.isVisible(), false, `${lang}/${viewport.width}: hidden in the Table view`);
          await page.locator("#tab-info").click();
          const disclosure = box.locator("xpath=ancestor::details[1]");
          if (await disclosure.count() && !(await disclosure.evaluate(el => el.open)))
            await disclosure.locator("summary").click();
          await box.waitFor({ state: "visible" });
          assert.ok(await box.locator("p").evaluate((e) => e.scrollHeight <= e.clientHeight + 1), `${lang}/${viewport.width}: in full`);
          assert.equal(await box.getByRole("button").count(), 0, `${lang}/${viewport.width}: no toggle`);
          await page.close();
        }
      }
    });

    await step("the fixtures link a match page only in the next round; chance tables link clubs, not their chance pages, with one link to the races", async () => {
      for (const lang of LANGS) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        await page.goto(`${BASE_URL}/${lang}/premier-league`);
        const select = page.getByTestId("matchday-select");
        const rounds = await select.locator("option").evaluateAll((o) => o.map((x) => x.value));
        const withLinks = [];
        for (const round of rounds) {
          await select.selectOption(round);
          const links = await page.getByTestId("fixtures").getByTestId("match-preview-link").evaluateAll((a) => a.map((x) => ({ href: x.getAttribute("href"), rel: x.getAttribute("rel") })));
          if (links.length) withLinks.push(round);
          for (const l of links) assert.equal(l.rel, "nofollow", `${lang}: ${l.href}`);
        }
        assert.equal(withLinks.length, 1, `${lang}: match pages linked from rounds ${withLinks}`);
        // The chances: no link to a club's chance pages in the table or in the races, the races link the club pages.
        await page.goto(`${BASE_URL}/${lang}/premier-league#chances`);
        const grid = page.getByTestId("chances");
        await grid.locator("tbody tr").first().waitFor();
        assert.equal(await grid.locator('a[href*="/chances/"]').count(), 0, `${lang}: the table links no chance page`);
        assert.equal(await page.locator('[data-testid="hub-chances"] a[href*="/chances/"]').count(), 0, `${lang}: the races link no chance page`);
        const raceLinks = await page.locator('[data-testid="hub-chances"] [data-testid="chance-row"] a').evaluateAll((a) => a.map((x) => x.getAttribute("href")));
        assert.ok(raceLinks.length > 0);
        for (const href of raceLinks) assert.match(href, new RegExp(`^/${lang}/premier-league/team/[a-z0-9-]+$`));
        const races = page.getByTestId("grid-races-link");
        assert.equal(await races.count(), 1, `${lang}: one link to the races`);
        const hash = await races.getAttribute("href");
        assert.equal(await page.locator(hash).count(), 1, `${lang}: ${hash} is a race on the page`);
        await page.close();
      }
    });

    await step("a club page links only its next game's preview", async () => {
      for (const lang of LANGS) {
        const page = await browser.newPage();
        await page.goto(`${BASE_URL}/${lang}/premier-league`);
        const club = await page.locator('a[href*="/premier-league/team/"]').first().getAttribute("href");
        await page.goto(`${BASE_URL}${club}`);
        assert.ok((await page.getByTestId("club-match-link").count()) <= 1, `${lang}: fixtures link at most the next game`);
        assert.ok((await page.locator('[data-testid="club-next"] a.pv').count()) <= 1, `${lang}: the next list links only the first game`);
        await page.close();
      }
    });

    console.log("league intros and links: ok");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
