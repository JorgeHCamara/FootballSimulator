// A league page's intro and the links it no longer gives to noindex pages (#225), on a sample build:
// - Every league of one table has a short intro under its title, in the server HTML, in EN, PT and ES, with no dash
//   as punctuation; a league of another format (MLS, a continental competition, a cup) has none.
// - On a phone it shows two lines with a Read more toggle (the whole text stays in the HTML), on a desktop in full, and
//   nothing under it moves once the page is interactive.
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
const READ_MORE = { en: "Read more", pt: "Leia mais", es: "Leer más" };

const ONLY = process.env.E2E_ONLY;
async function step(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  process.stdout.write(`- ${name} … `);
  await fn();
  console.log("ok");
}

const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const introOf = (html) => {
  const m = html.match(/<div class="[^"]*"[^>]*data-testid="league-intro"[^>]*><p[^>]*>([\s\S]*?)<\/p>/);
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
          assert.ok(words >= 12 && words <= 70, `${lang}/${slug}: ${words} words`);
          seen.add(intro);
        }
        assert.equal(seen.size, 3, `${slug}: a text per language`);
      }
      for (const slug of WITHOUT_INTRO) {
        const html = await (await fetch(`${BASE_URL}/en/${slug}`)).text();
        assert.equal(introOf(html), null, `${slug}: no intro`);
      }
    });

    await step("on a phone two lines and a Read more toggle, on a desktop in full; the page doesn't move when it becomes interactive", async () => {
      for (const lang of LANGS) {
        const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await phone.goto(`${BASE_URL}/${lang}/premier-league`, { waitUntil: "domcontentloaded" });
        const box = phone.getByTestId("league-intro");
        await box.waitFor();
        const barTop = () => phone.locator(".sim-bar").evaluate((e) => Math.round(e.getBoundingClientRect().top + scrollY));
        const before = await barTop();
        await phone.waitForLoadState("networkidle");
        await phone.waitForTimeout(500);
        assert.ok(Math.abs((await barTop()) - before) <= 1, `${lang}: the simulator's bar doesn't shift (${before} to ${await barTop()})`);
        const p = box.locator("p");
        const clamped = await p.evaluate((e) => e.scrollHeight > e.clientHeight + 1);
        assert.ok(clamped, `${lang}: clamped on a phone`);
        const toggle = box.getByRole("button", { name: READ_MORE[lang] });
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");
        await toggle.click();
        assert.equal(await p.evaluate((e) => e.scrollHeight > e.clientHeight + 1), false, `${lang}: open in full`);
        assert.equal(await box.getByRole("button").getAttribute("aria-expanded"), "true");
        await phone.close();
        const desktop = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        await desktop.goto(`${BASE_URL}/${lang}/premier-league`);
        const full = await desktop.getByTestId("league-intro").locator("p").evaluate((e) => e.scrollHeight <= e.clientHeight + 1);
        assert.ok(full, `${lang}: in full on a desktop`);
        assert.equal(await desktop.getByTestId("league-intro").getByRole("button").isVisible(), false, `${lang}: no toggle on a desktop`);
        await desktop.close();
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
