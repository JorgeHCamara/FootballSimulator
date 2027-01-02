// Run against a sample server. Série C uses the committed clubs even in sample mode.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { createWorld, playSeason, startNextSeason } = require("../src/lib/myWorld.ts");
const { worldSquadSeason } = require("../src/lib/worldSquad.ts");
const base = process.env.BASE_URL ?? "http://localhost:3000";

(async () => {
  const pack = await (await fetch(base + "/data/my-world/start.json")).json();
  // The sample top two divisions follow the machine clock.
  for (const league of pack.leagues) league.year = 2026;
  const world = createWorld(pack, { league: "BSC", club: 20043 }, 42);
  const next = startNextSeason(playSeason(world));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    for (const [locale, width, save] of [["en", 1280, world], ["pt", 375, next], ["es", 320, world]]) {
      const page = await browser.newPage({ viewport: { width, height: 850 }, reducedMotion: "reduce" });
      page.setDefaultNavigationTimeout(90000);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      const requests = [];
      page.on("request", r => { if (r.url().includes("/squads/")) requests.push(r.url()); });
      const squad = page.getByTestId("club-squad");
      const rows = squad.locator("tbody tr");
      const fits = async () => {
        await page.evaluate(() => document.fonts.ready);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no page overflow");
        assert.ok(await squad.evaluate(s => s.scrollWidth <= s.clientWidth), "no squad overflow");
        assert.ok(await rows.first().evaluate(tr => {
          const cells = [...tr.children].map(el => el.getBoundingClientRect());
          return cells.every((c,i) => cells.every((d,j) => i === j || c.right <= d.left || c.left >= d.right || c.bottom <= d.top || c.top >= d.bottom));
        }), "no overlapping player fields");
      };
      await page.goto(base + "/" + locale + "/brasileirao-serie-c/team/maranhao");
      assert.equal(requests.length, 0);
      await page.getByTestId("public-squad").locator("summary").click();
      await rows.first().waitFor();
      assert.equal(requests.length, 1);
      assert.ok(requests[0].endsWith("/brazil.json"));
      const player = rows.first().locator("th");
      assert.equal(await player.innerText(), "Jean");
      assert.equal(await rows.first().locator("td").nth(2).innerText(), "33");
      const exported = (await rows.locator("strong").allTextContents()).map(Number);
      assert.equal(exported[0], 67);
      await fits();
      await page.evaluate(value => localStorage.setItem("footsimu:my-world", JSON.stringify(value)), save);
      await page.goto(base + "/" + locale + "/my-world");
      await page.getByTestId("world-club-open").click();
      await rows.first().waitFor();
      assert.equal(await player.innerText(), "Jean");
      assert.equal(await rows.first().locator("td").nth(2).innerText(), String(33 + save.history.length));
      const ratings = (await rows.locator("strong").allTextContents()).map(Number);
      const q = Number(await page.getByTestId("world-club-quality").innerText());
      const opening = worldSquadSeason(world, world.userClub).quality;
      assert.deepEqual(ratings, exported.map(ovr => Math.min(99, Math.max(1, ovr + q - opening))));
      await fits();
      await page.getByTestId("world-club-select").selectOption(String(save.divisions[0].clubs.find(id => !save.clubs[id].crest)));
      await squad.waitFor({ state: "detached" });
      assert.deepEqual(errors, []);
      await page.close();
      console.log(locale, width, ratings.length, "players, Q", q);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
