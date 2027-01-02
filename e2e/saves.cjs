// Run against a sample production build with BASE_URL=http://localhost:3000 node e2e/saves.cjs
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const base = process.env.BASE_URL ?? "http://localhost:3000";
const WORLD = "footsimu:my-world";
const CAREER = "footsimu-career";

// Measure writable UTF-16 units in this origin, including the probe key.
// Leave the last successful write in place to provoke a genuine quota error.
async function fill(page) {
  return page.evaluate(() => {
    const key = "quota-test";
    let low = 0, high = 12 * 1024 * 1024;
    while (high - low > 1) {
      const size = Math.floor((high + low) / 2);
      try {
        localStorage.setItem(key, "界".repeat(size));
        low = size;
      } catch (e) {
        if (e.name !== "QuotaExceededError") throw e;
        high = size;
      }
    }
    if (!low || high === 12 * 1024 * 1024) throw new Error("Cannot measure storage");
    return low + key.length;
  });
}
const release = page => page.evaluate(() => localStorage.removeItem("quota-test"));
const block = page => page.evaluate(() => {
  window.previousStorage = Object.getOwnPropertyDescriptor(window, "localStorage");
  Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new DOMException("Blocked", "SecurityError"); } });
});
const restore = page => page.evaluate(() => Object.defineProperty(window, "localStorage", window.previousStorage));
const read = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
const put = (page, key, state) => page.evaluate(([k, value]) => localStorage.setItem(k, value), [key, JSON.stringify(state)]);

async function run(browser) {
  const { createWorld, WORLD_COUNTRIES, playSeason, startNextSeason, simulateOfflineSeason, simulateRest } = await import("../src/lib/myWorld.ts");
  const { simulateWorldCupRest } = await import("../src/lib/worldCups.ts");
  const { createRng } = await import("../src/engine/rng.ts");
  const { buildCareerData, careerDataVersion } = await import("../src/lib/career/buildData.ts");
  const { parseCareerData } = await import("../src/lib/career/data.ts");
  const { newCareer, choose } = await import("../src/lib/career/game.ts");
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const id = name => page.getByTestId(name);
  const pack = await (await fetch(base + "/data/my-world/start.json")).json();
  const first = createWorld(pack, { league: "PL", club: pack.leagues.find(l => l.code === "PL").teams[0].id, countries: WORLD_COUNTRIES }, 42, new Date(0));
  assert.equal(first.countries.length, 6);
  assert.equal(first.divisions.length, 15);
  await page.goto(base + "/en/my-world");
  await id("world-limit").waitFor();
  assert.match(await id("world-limit").innerText(), /50.*20/);
  const capacity = await fill(page);
  await release(page);

  await put(page, WORLD, first);
  await page.reload();
  await id("world-simulate-rest").waitFor();
  const initial = await read(page, WORLD);
  await fill(page);
  await id("world-simulate-rest").click();
  await id("world-unsaved").waitFor();
  assert.equal(await id("world-saved-note").count(), 0);
  await id("world-retry-save").click();
  assert.ok(await id("world-unsaved").isVisible());
  assert.equal(await read(page, WORLD), initial);
  await release(page);
  await id("world-retry-save").click();
  await id("world-unsaved").waitFor({ state: "detached" });
  assert.notEqual(await read(page, WORLD), initial);
  console.log("My World quota failure and retry passed");

  // News follows the recap. Show the entire world until the player chooses countries.
  const review = playSeason(first);
  const others = review.divisions[0].clubs.filter(id => id !== first.userClub).slice(0, 3);
  const spanish = review.divisions.find(d => d.code === "PD").clubs[0];
  const englishStories = [[first.userClub, 2, "takeover"], ...others.map(id => [id, 2, "project"])];
  review.evolution.events = { version: 1, starts: [[spanish, 2, "investment"], ...englishStories] };
  await put(page, WORLD, review);
  await page.setViewportSize({ width: 375, height: 720 });
  await page.reload();
  const news = id("world-news");
  const stories = news.getByTestId("world-news-story");
  await id("world-review").waitFor();
  assert.equal(await news.count(), 0);
  assert.equal(await id("world-review").getByTestId("club-news").count(), 0);
  await id("world-start-season").click();
  await news.waitFor();
  assert.match(await stories.first().innerText(), /New owners/i);
  assert.equal(await stories.count(), 5);
  assert.ok(await stories.last().isVisible());
  assert.ok(await news.evaluate(el => el.scrollWidth <= el.clientWidth));
  await id("world-news-edit").click();
  assert.ok(await id("world-news-all").isChecked());
  await id("world-news-all").click();
  await id("world-news-country-ESP").click();
  await id("world-news-save").click();
  assert.equal(await stories.count(), 1);
  assert.match(await stories.first().innerText(), /Major investment/i);
  const followed = JSON.parse(await read(page, WORLD));
  assert.deepEqual(followed.newsCountries, ["ESP"]);
  assert.equal(followed.review, false);
  await page.reload();
  await id("world-news-open").click();
  await stories.first().waitFor();
  assert.equal(await stories.count(), 1);
  assert.match(await stories.first().innerText(), /Major investment/i);
  await id("world-news-close").click();
  const currentProgress = id("world-progress");
  await currentProgress.locator("summary").first().click();
  const active = currentProgress.getByTestId("active-club-event").filter({ hasText: "New owners" });
  await active.waitFor();
  assert.equal(await active.textContent(), "New owners");

  // Starting from the tables skips an empty issue, while News still lets players change coverage.
  const quiet = structuredClone(review);
  quiet.newsCountries = followed.newsCountries;
  quiet.evolution.events.starts = englishStories;
  await put(page, WORLD, quiet);
  await page.reload();
  await id("world-review-keep").click();
  assert.equal(await news.count(), 0);
  await id("world-review-next").click();
  await id("world-left-card").waitFor();
  assert.equal(await news.count(), 0);
  await id("world-news-open").click();
  await news.waitFor();
  assert.equal(await stories.count(), 0);
  await id("world-news-edit").click();
  await id("world-news-all").click();
  await id("world-news-save").click();
  assert.equal(await stories.count(), englishStories.length);
  assert.equal(JSON.parse(await read(page, WORLD)).newsCountries, undefined);
  await id("world-news-close").click();
  console.log("My World news, saved coverage and empty season passed");
  await page.setViewportSize({ width: 1280, height: 720 });
  let world = first;
  for (let i = 0; i < 49; i++) world = startNextSeason(playSeason(world));
  const rng = createRng(86);
  for (const d of world.divisions) world = simulateRest(world, d.code, rng);
  for (const c of world.cups) world = simulateWorldCupRest(world, c.code, rng);
  await put(page, WORLD, world);
  await page.reload();
  await id("world-end-season").waitFor();
  await block(page);
  await id("world-end-season").click();
  await id("world-review").getByTestId("world-complete").waitFor();
  await id("world-unsaved").waitFor();
  await restore(page);
  assert.equal(JSON.parse(await read(page, WORLD)).history.length, 49);
  await id("world-retry-save").click();
  await id("world-unsaved").waitFor({ state: "detached" });
  const completed = await read(page, WORLD);
  const archive = JSON.parse(completed);
  assert.equal(archive.history.length, 50);
  assert.ok(archive.evolution.events.starts.every(e => e[1] <= 50));
  for (const [i, record] of archive.history.entries()) {
    assert.equal(record.divisions.length, 15);
    assert.ok(record.divisions.every(d => d.rows.length && d.progress.length === d.rows.length && !!d.games === (i >= 30)));
    assert.ok(record.cups.every(c => c.final && !!c.ties === (i >= 30)));
  }
  await page.reload();
  await id("world-review").getByTestId("world-complete").waitFor();
  assert.equal(await id("world-start-season").count(), 0);
  await id("world-review-keep").click();
  assert.equal(await id("world-review-next").count(), 0);
  assert.equal(await id("world-actions").count(), 0);
  await id("world-tabs").locator('[data-league="PL"]').click();
  const years = id("world-season-select");
  assert.equal(await years.locator("option").count(), 50);
  await years.selectOption(String(first.year));
  await id("world-past-table").waitFor();
  await id("world-past-no-fixtures").waitFor();
  await id("world-progress").locator("summary").click();
  await id("world-progress").locator("tbody tr").first().waitFor();
  const [, affectedYear] = archive.evolution.events.starts[0];
  await years.selectOption(String(first.year + affectedYear - 2));
  const progress = id("world-progress");
  if (!await progress.evaluate(el => el.open)) await progress.locator("summary").first().click();
  await progress.getByTestId("world-news-archive").click();
  await stories.first().waitFor();
  await id("world-news-close").click();
  await years.selectOption(String(first.year + 30));
  await id("world-fixtures").getByTestId("match-row").first().waitFor();
  await id("world-tabs").locator('[data-league="FAC"]').click();
  await id("world-past-cup").waitFor();
  await id("world-new-button").click();
  await id("world-new-cancel").click();
  assert.equal(await read(page, WORLD), completed);
  console.log("Season 50 completion, blocked storage, archive and reload passed");

  const body = buildCareerData();
  const data = parseCareerData(body, careerDataVersion(body));
  const career = newCareer(data, { name: "Test", number: 9, foot: "right", position: "ST", country: "England", speed: "intense", seed: 42 });
  // Use a real pending offer, then set just its event label for this fixture.
  let offers = choose(data, career, 0);
  while (!offers.retired && !offers.decision.options.some(o => o.kind === "club")) offers = choose(data, offers, 0);
  const target = offers.decision.options.find(o => o.kind === "club");
  offers.evolution.events = { version: 1, starts: [[target.club, offers.evolution.seasons + 1, "generation"]] };
  await put(page, CAREER, offers);
  await page.goto(base + "/en/career");
  await id("career-resume").click();
  const project = id("career-offer").getByTestId("active-club-event").first();
  await project.waitFor();
  assert.equal(await project.textContent(), "Golden generation");
  await put(page, CAREER, career);
  await page.goto(base + "/en/career");
  await id("career-resume").click();
  await id("youth-next").waitFor();
  await block(page);
  await id("youth-next").click();
  await id("career-unsaved").waitFor();
  await restore(page);
  assert.ok(JSON.parse(await read(page, CAREER)).youth);
  await id("career-retry-save").click();
  await id("career-unsaved").waitFor({ state: "detached" });
  let exhausted = false, sawNews = false;
  for (let i = 0; i < 60 && !await id("career-end").isVisible(); i++) {
    const testQuota = !exhausted && await page.evaluate(k => JSON.parse(localStorage.getItem(k)).age === 34, CAREER);
    const before = testQuota ? await read(page, CAREER) : null;
    if (testQuota) await fill(page);
    await id("career-decision").locator("button").first().click();
    if (testQuota) {
      if (await id("career-unsaved").isVisible()) {
        assert.equal(await read(page, CAREER), before);
        await id("career-retry-save").click();
        assert.ok(await id("career-unsaved").isVisible());
        await release(page);
        await id("career-retry-save").click();
        await id("career-unsaved").waitFor({ state: "detached" });
        assert.notEqual(await read(page, CAREER), before);
        exhausted = JSON.parse(await read(page, CAREER)).age === 35;
      } else await release(page);
    }
    assert.equal(await id("career-unsaved").count(), 0);
    if (await id("event-reveal").isVisible()) await id("event-reveal").getByRole("button").click();
    if (await id("tournament-skip").isVisible()) {
      await id("tournament-skip").click();
      await id("tournament-continue").click();
    }
    if (await id("career-reveal").isVisible()) {
      assert.equal(await id("career-reveal").getByTestId("club-news").count(), 0);
      await id("career-reveal").press("Escape");
      await id("career-reveal").waitFor({ state: "detached" });
      if (await id("career-news-confirm").isVisible()) await id("career-news-confirm").click();
      if (await id("career-news").isVisible()) {
        const count = await id("career-news-story").count();
        assert.ok(count > 0 && count <= 3);
        sawNews = true;
        await id("career-news-next").click();
      }
    }
  }
  assert.ok(exhausted);
  assert.ok(sawNews);
  await id("career-end").waitFor();
  const retired = await read(page, CAREER);
  assert.equal(JSON.parse(retired).age, 41);
  assert.ok(JSON.parse(retired).retired);
  assert.ok(JSON.parse(retired).news.clubCountry);
  await page.reload();
  await id("career-resume").click();
  await id("career-end").waitFor();
  assert.equal(await read(page, WORLD), completed);
  assert.equal(await read(page, CAREER), retired);
  const remaining = await fill(page);
  await release(page);
  const journal = JSON.stringify(archive.evolution.events).length + JSON.stringify(JSON.parse(retired).evolution.events).length;
  console.log({ journal });
  assert.ok(journal < 25000);
  const used = capacity - remaining;
  console.log({ chromium: browser.version(), world: completed.length, career: retired.length, capacity, used, remaining,
    percent: (100 * used / capacity).toFixed(2) });
  assert.equal(used, completed.length + retired.length + WORLD.length + CAREER.length);
  // An old save already over the limit can be viewed without rewriting it.
  const legacy = simulateOfflineSeason(archive);
  await put(page, WORLD, legacy);
  await page.goto(base + "/en/my-world");
  const completion = id("world-review").getByTestId("world-complete");
  await completion.waitFor();
  assert.match(await completion.innerText(), /51 seasons/);
  await id("world-review-keep").click();
  assert.equal(await years.locator("option").count(), 51);
  assert.equal(await id("world-review-next").count(), 0);
  assert.equal(await read(page, WORLD), JSON.stringify(legacy));
  await id("world-new-button").click();
  await id("world-new-confirm").click();
  await id("world-setup").waitFor();
  assert.equal(await read(page, WORLD), null);
  assert.equal(await read(page, CAREER), retired);
  assert.deepEqual(errors, []);
  await page.close();

  // A failed very first save has no prior bytes. Retry must work on mobile
  // without starting over or changing languages.
  for (const locale of ["pt", "es"]) {
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const messages = require(`../messages/${locale}.json`);
    for (const [mode, route, words, key] of [["career", "career", messages.Career, CAREER], ["world", "my-world", messages.World, WORLD]]) {
      await mobile.goto(`${base}/${locale}/${route}`);
      await mobile.getByTestId(mode + "-setup").waitFor();
      if (mode === "world") {
        await mobile.locator(".world-shuffle").click();
        assert.match(await mobile.getByTestId("world-limit").innerText(), /50.*20/);
      }
      await block(mobile);
      await mobile.getByTestId(mode === "world" ? "world-create" : "career-start").click();
      const alert = mobile.getByTestId(mode + "-unsaved");
      await alert.waitFor();
      assert.equal(await alert.locator("span").innerText(), words.notSaved);
      assert.ok(await alert.evaluate(el => el.getBoundingClientRect().top < innerHeight && el.getBoundingClientRect().bottom > 0));
      await restore(mobile);
      assert.equal(await read(mobile, key), null);
      await mobile.getByTestId(mode + "-retry-save").click();
      await alert.waitFor({ state: "detached" });
      assert.ok(await read(mobile, key));
    }
    await put(mobile, WORLD, review);
    await mobile.reload();
    await mobile.getByTestId("world-start-season").click();
    const headline = mobile.getByTestId("world-news-story").first();
    await headline.waitFor();
    assert.ok((await headline.innerText()).toLowerCase().includes(messages.ClubNews.takeover.toLowerCase()));
    await mobile.close();
    console.log(locale, "blocked first save and retry passed in both modes");
  }
}

(async () => {
  const browser = await chromium.launch();
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
