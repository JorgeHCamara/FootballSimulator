// FootSimu Career (issue #267), on a sample build:
// - /career in EN/PT/ES: one H1, the career guide, indexable, in the
//   sitemap and linked from the navigation;
// - the clubs' data file: fetched only once a game starts, kept for a year (immutable);
// - a whole career on phones and desktops: set-up, academy offers, the timeline's full tables (a button with
//   aria-expanded, a caption, the player's row marked with a label), the end card without a seed, and a career resumed
//   after a reload;
// - retirement legacy scores, a 1200x630 Career Card PNG, download, Web Share, X and copy actions in EN/PT/ES;
// - fresh careers draw independent internal seeds.
//
// Usage: with a sample build running (FOOTSIMU_SAMPLE_DATA=1 npm run build && npm start):
//   BASE_URL=http://localhost:3000 node e2e/career.cjs

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const ONLY = process.env.E2E_ONLY;
async function step(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  process.stdout.write(`- ${name} … `);
  await fn();
  console.log("ok");
}

/** Taps a position's spot on the set-up's pitch map (the spot people see; its radio is visually hidden). */
const tapSpot = (page, position) => page.getByTestId("career-pitch").locator("label", { has: page.getByTestId(`career-pos-${position}`) }).click();

const blockCrests = process.env.E2E_BLOCK_CRESTS === "1";
let blocked = 0;
let loaded = 0;

async function watchCrests(page) {
  if (blockCrests) {
    await page.route("**/badges/**", route => {
      blocked++;
      return route.abort();
    });
  }
  page.on("response", response => {
    if (new URL(response.url()).pathname.startsWith("/badges/") && response.ok()) loaded++;
  });
}

async function assertPrivate(page) {
  assert.doesNotMatch(await page.getByTestId("career-page").innerText(), /\b(seed|semente|semilla)\b/i);
  assert.equal(await page.locator('[data-testid*="seed" i], input[name*="seed" i], input[id*="seed" i], a[href*="seed=" i]').count(), 0);
  assert.equal(new URL(page.url()).search, "");
}

async function assertGuides(page, setup) {
  assert.equal(await page.locator("#career-how").count(), setup ? 1 : 0);
  assert.equal(await page.locator('ol[aria-labelledby="career-how"] > li').count(), setup ? 4 : 0);
  assert.equal(await page.locator("#career-drives, #career-rules, #faq-title").count(), 0);
}

async function finishNews(page) {
  const confirm = page.getByTestId("career-news-confirm");
  if (await confirm.isVisible()) await confirm.click();
  const next = page.getByTestId("career-news-next");
  if (await next.isVisible()) await next.click();
}

async function continueSeason(page) {
  await page.getByTestId("career-next").click();
  await finishNews(page);
}

async function internationalSave(country, seed, age) {
  const { buildCareerData, careerDataVersion } = await import("../src/lib/career/buildData.ts");
  const { parseCareerData } = await import("../src/lib/career/data.ts");
  const { newCareer } = await import("../src/lib/career/game.ts");
  const body = buildCareerData();
  const data = parseCareerData(body, careerDataVersion(body));
  const save = newCareer(data, { country, seed, position: "LW", name: "M. Laurent", number: 7, foot: "right", speed: "intense" });
  delete save.youth;
  return JSON.stringify({ ...save, age, club: 86, league: "PD", initialOvr: 95, until: 30, signed: 26,
    decision: { kind: "continue", options: [{ kind: "stay" }] } });
}

async function playThrough(page, lang) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${BASE_URL}/${lang}/career`);
  await page.getByTestId("career-setup").waitFor();
  await assertPrivate(page);
  await assertGuides(page, true);
  const name = { en: "Name", pt: "Nome", es: "Nombre" }[lang];
  assert.equal(await page.getByLabel(name, { exact: true }).getAttribute("data-testid"), "career-name");
  await page.getByTestId("career-country").click();
  const countries = await page.locator("[data-country]").allTextContents();
  assert.equal(countries.length, 37);
  assert.equal(await page.locator('[data-country] svg:first-child use[href*="flags.svg"]').count(), countries.length);
  await page.keyboard.press("Escape");
  assert.deepEqual(countries, [...countries].sort(new Intl.Collator(lang, { sensitivity: "base" }).compare));
  const position = "ST";
  await tapSpot(page, position);
  await page.getByTestId("career-country").click();
  await page.locator('[data-country="England"]').click();
  assert.equal(await page.locator("[name=career-speed]").count(), 0);
  assert.doesNotMatch(await page.getByTestId("career-setup").innerText(), /Intens[ae]/i);
  await page.getByTestId("career-start").click();
  await page.getByTestId("youth-next").click();
  await page.getByTestId("career-decision").waitFor();
  await assertGuides(page, false);
  assert.doesNotMatch(await page.getByTestId("career-game").textContent(), /scout|olheiro|ojeador|poten[ct]ial/i);
  for (let i = 0; i < 60; i++) {
    if (await page.getByTestId("career-end").isVisible()) break;
    const first = page.locator('[data-testid="career-decision"] button').first();
    await first.click();
    const outcome = page.getByTestId("event-reveal");
    if (await outcome.isVisible()) {
      assert.notEqual(await outcome.getAttribute("data-event-result"), "pending");
      await outcome.getByRole("button").click();
    }
    if (await page.getByTestId("tournament-skip").isVisible()) {
      await page.getByTestId("tournament-skip").click();
      await page.getByTestId("tournament-continue").click();
    }
    const recap = page.getByTestId("career-reveal");
    if (await recap.isVisible()) {
      assert.equal(await page.getByTestId("career-run").count(), 0);
      const message = await page.evaluate(() => JSON.parse(localStorage.getItem("footsimu-career")).blocks.at(-1).seasons[0].manager);
      const feedback = recap.getByTestId("manager-feedback");
      assert.equal(await feedback.count(), message ? 1 : 0);
      if (message) {
        const club = await recap.locator("[data-team] h3").textContent();
        assert.equal(await feedback.locator("figcaption").textContent(),
          { en: `${club} manager`, pt: `Treinador · ${club}`, es: `Entrenador · ${club}` }[lang]);
        assert.doesNotMatch(await feedback.innerText(), /Career\.manager|poten[ct]ial/i);
      }
      assert.equal(await recap.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
      await page.keyboard.press("Escape");
      await recap.waitFor({ state: "detached" });
      await finishNews(page);
    }
  }
  await page.getByTestId("career-end").waitFor();
  await assertPrivate(page);
  const internal = await page.evaluate(() => JSON.parse(localStorage.getItem("footsimu-career")).setup.seed);
  assert.ok(Number.isInteger(internal));
  if (internal > 99999) assert.ok(!(await page.getByTestId("career-end").innerText()).includes(String(internal)));
  return internal;
}

(async () => {
  const browser = await chromium.launch();
  try {
    await step("/career in EN/PT/ES: one H1, career guide and game markup, indexable, no dashes in its copy", async () => {
      for (const lang of ["en", "pt", "es"]) {
        const res = await fetch(`${BASE_URL}/${lang}/career`);
        assert.equal(res.status, 200, lang);
        const html = await res.text();
        assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1, `${lang}: one H1`);
        assert.doesNotMatch(res.headers.get("x-robots-tag") ?? "", /noindex/i);
        assert.match(html, /<meta name="robots" content="index, follow, max-image-preview:large"/);
        const graph = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)]
          .flatMap(([, json]) => JSON.parse(json)["@graph"] ?? []);
        const game = graph.find((node) => node["@type"]?.includes("VideoGame"));
        assert.equal(game.inLanguage, lang);
        assert.equal(game.isAccessibleForFree, true);
        assert.equal(new URL(game.url).pathname, `/${lang}/career`);
        assert.ok(html.includes(`property="og:image" content="${game.image}"`));
        for (const code of ["en", "pt", "es", "x-default"]) {
          const target = code === "x-default" ? "en" : code.slice(0, 2);
          assert.ok(html.toLowerCase().includes(`hreflang="${code.toLowerCase()}" href="${new URL(game.url).origin}/${target}/career"`));
        }
        assert.doesNotMatch(html, /"@type":"FAQPage"/, `${lang}: no stale FAQ markup`);
        assert.match(html, new RegExp(`<link rel="canonical" href="[^"]*/${lang}/career"`), `${lang}: canonical`);
        const guide = html.match(/<ol[^>]*aria-labelledby="career-how"[^>]*>([\s\S]*?)<\/ol>/)?.[1];
        assert.ok(guide, `${lang}: server-rendered guide`);
        assert.equal((guide.match(/<h3>/g) ?? []).length, 4);
        assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ""), /[—]/, `${lang}: no em dash`);
      }
    });

    await step("in the sitemap, linked from the home page or a league page", async () => {
      const sitemap = await (await fetch(`${BASE_URL}/sitemap.xml`)).text();
      const ids = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      let all = sitemap;
      for (const id of ids) if (id.endsWith(".xml")) all += await (await fetch(id.replace(/^https?:\/\/[^/]+/, BASE_URL))).text();
      for (const lang of ["en", "pt", "es"]) assert.ok(all.includes(`/${lang}/career</loc>`), lang);
      for (const path of ["/en", "/en/premier-league", "/pt/my-world"]) {
        const html = await (await fetch(`${BASE_URL}${path}`)).text();
        assert.ok(html.includes(`href="${path.slice(0, 3)}/career"`), path);
      }
    });

    await step("the data file: fetched once a game starts, kept for a year", async () => {
      const page = await browser.newPage();
      await watchCrests(page);
      const asked = [];
      page.on("request", (r) => r.url().includes("/career/career.") && asked.push(r.url()));
      await page.goto(`${BASE_URL}/en/career`);
      await page.getByTestId("career-setup").waitFor();
      assert.equal(asked.length, 0, "not before the game starts");
      await page.getByTestId("career-start").click();
      await page.getByTestId("youth-next").click();
      await page.getByTestId("career-decision").waitFor();
      assert.equal(asked.length, 1);
      const res = await fetch(asked[0]);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("cache-control"), "public, max-age=31536000, immutable");
      assert.match(await res.text(), /^L\|PL\|Premier League\|England\|gb-eng\|0\|38\|/);
      await page.close();
    });

    await step("club news follows the recap, saves the filter and skips an empty issue", async () => {
      const { buildCareerData, careerDataVersion } = await import("../src/lib/career/buildData.ts");
      const { parseCareerData } = await import("../src/lib/career/data.ts");
      const { newCareer } = await import("../src/lib/career/game.ts");
      const body = buildCareerData();
      const data = parseCareerData(body, careerDataVersion(body));
      // The opening issue for this seed has five stories, none in England.
      const start = newCareer(data, { country: "England", seed: 1, position: "ST", name: "Test", number: 9, foot: "right", speed: "intense" });
      delete start.youth;
      const page = await browser.newPage({ viewport: { width: 320, height: 700 }, reducedMotion: "reduce" });
      const id = name => page.getByTestId(name);
      const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("footsimu-career")));
      async function resume(state) {
        await page.evaluate(save => localStorage.setItem("footsimu-career", JSON.stringify(save)), state);
        await page.reload();
        await id("career-resume").click();
      }
      await page.goto(`${BASE_URL}/en/career`);
      const picker = id("career-news-picker");
      const stories = id("career-news-story");
      const europe = id("career-news-region-Europe");
      const england = id("career-news-country-England");
      const world = id("career-news-world");
      async function firstRecap() {
        await resume(start);
        await id("career-offer").first().click();
        await id("career-next").waitFor();
        assert.equal(await id("club-news").count(), 0);
        assert.equal(await picker.isVisible(), false);
        await id("career-next").click();
        await picker.waitFor();
        assert.ok(await picker.evaluate(el => el.scrollWidth <= el.clientWidth));
        assert.ok(await europe.isChecked() && await england.isChecked());
        assert.ok(!await world.isChecked());
      }
      await firstRecap();
      await world.click();
      await id("career-news-confirm").click();
      await id("career-news").waitFor();
      assert.equal((await saved()).news.countries, "all");
      assert.equal(await stories.count(), 3);
      assert.equal(await id("career-news-next").count(), 1);
      await id("career-news-all").click();
      assert.equal(await stories.count(), 5);
      assert.ok(await id("career-news").evaluate(el => el.scrollWidth <= el.clientWidth));
      await id("career-news-next").click();
      await id("career-decision").waitFor();

      // Add a home club update to the existing international stories.
      const season = await saved();
      season.evolution.events.starts.push([season.club, 2, "investment"]);
      await page.setViewportSize({ width: 1280, height: 900 });
      await resume(season);
      await id("career-news-open").click();
      assert.ok((await stories.first().innerText()).includes(data.club.get(season.club).name));
      await id("career-news-edit").click();
      assert.ok(await world.isChecked());
      await world.click();
      await england.click();
      await id("career-news-confirm").click();
      assert.equal(await stories.count(), 1);
      assert.deepEqual((await saved()).news, { clubCountry: "England", countries: ["England"] });
      await id("career-news-next").click();
      await page.reload();
      await id("career-resume").click();
      await id("career-news-open").click();
      await stories.first().waitFor();
      assert.equal(await stories.count(), 1);
      await id("career-news-next").click();

      // Replay the same first season with the home country only.
      await firstRecap();
      await europe.click();
      await england.click();
      await id("career-news-confirm").click();
      await id("career-decision").waitFor();
      assert.equal(await id("career-news").isVisible(), false);
      assert.deepEqual((await saved()).news.countries, ["England"]);
      await page.close();
    });

    await step("a World Cup resumes mid-group and skipping gives the same result with reduced motion", async () => {
      const page = await browser.newPage({ viewport: { width: 360, height: 780 } });
      await page.goto(`${BASE_URL}/en/career`);
      // France wins the 2038 final on penalties.
      const start = await internationalSave("France", 2455, 28);
      const call = page.getByTestId("career-call-up");
      const tournament = page.getByTestId("career-tournament");
      const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("footsimu-career")));
      let played;
      for (const reducedMotion of ["no-preference", "reduce"]) {
        const mobile = reducedMotion === "no-preference";
        await page.setViewportSize({ width: mobile ? 360 : 1280, height: 780 });
        await page.emulateMedia({ reducedMotion });
        await page.evaluate(save => localStorage.setItem("footsimu-career", save), start);
        await page.reload();
        await page.getByTestId("career-resume").click();
        await page.getByTestId("career-option-stay").click();
        if (reducedMotion === "no-preference") {
          await page.getByTestId("career-show-result").click();
          await call.waitFor();
          assert.equal(await call.getAttribute("data-call-up"), "world");
          assert.match(await call.innerText(), /World Cup 2038[\s\S]*Your first call-up[\s\S]*Your first World Cup/);
          assert.equal(await page.getByTestId("competition-results").count(), 0);
          assert.ok(await call.evaluate(el => el.scrollWidth <= el.clientWidth));
          await page.keyboard.press("Escape");
        }
        await tournament.waitFor();
        assert.equal(await call.count(), 0);
        assert.equal(await tournament.getAttribute("data-played"), "0");
        assert.equal(await tournament.locator("tbody tr").count(), 4);
        assert.equal(await tournament.locator("[data-result]").count(), 0);
        const standings = await tournament.getByRole("table").boundingBox();
        const skip = await page.getByTestId("tournament-skip").boundingBox();
        assert.ok(mobile ? standings.y >= skip.y + skip.height : standings.x >= skip.x + skip.width,
          "Group table stacks below the controls on a phone and beside them on desktop");
        assert.equal(await page.getByTestId("competition-results").count(), 0);
        assert.equal(await page.getByTestId("career-decision").count(), 0);
        if (reducedMotion === "no-preference") {
          for (let i = 1; i <= 8; i++) {
            await page.getByTestId("tournament-next").click();
            assert.equal(await tournament.getAttribute("data-played"), String(i));
            if (i === 1) {
              const partial = await saved();
              assert.equal(partial.pendingTournament.played, 1);
              assert.equal(partial.decision, null);
              assert.equal(partial.blocks.at(-1).seasons[0].tournament, undefined);
              const firstRound = await tournament.innerText();
              await page.reload();
              assert.match(await page.locator("[data-saved-player]").innerText(), /World Cup 2038/);
              await page.getByTestId("career-resume").click();
              assert.equal(await tournament.innerText(), firstRound);
            } else if (i === 3) {
              const stage = tournament.getByRole("combobox");
              assert.equal(await stage.inputValue(), "32");
              assert.equal(await tournament.locator("ul li").count(), 16);
              await stage.selectOption("0");
              assert.equal(await tournament.locator("tr[data-own=true] td").last().innerText(), "5");
            }
          }
        } else {
          await page.getByTestId("tournament-skip").click();
        }
        await page.getByTestId("tournament-continue").waitFor();
        assert.equal(await tournament.getAttribute("data-done"), "true");
        assert.equal(await tournament.getAttribute("data-played"), "8");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        await page.getByTestId("tournament-continue").click();
        await page.getByTestId("career-next").waitFor();
        const finished = await saved();
        assert.ok(!finished.pendingTournament);
        const { tournament: cup, international, awards } = finished.blocks.at(-1).seasons[0];
        assert.equal(cup.won, true);
        assert.equal(cup.games.at(-1).pens, true);
        const result = { cup, international, awards, decision: finished.decision };
        if (played) assert.deepEqual(result, played);
        else played = result;
        assert.equal(await page.getByTestId("career-tournament-history").locator("[data-cup-game]").count(), 8);
        assert.match(await page.getByTestId("competition-results").innerText(), /World Cup 2038/);
      }

      // Next year France calls the player again without a tournament.
      // Check the first screen after the fixtures, before any timer could dismiss it.
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.evaluate(() => {
        const key = "footsimu-career";
        const save = JSON.parse(localStorage.getItem(key));
        save.decision = { kind: "continue", options: [{ kind: "stay" }] };
        localStorage.setItem(key, JSON.stringify(save));
      });
      await page.reload();
      await page.getByTestId("career-resume").click();
      await page.getByTestId("career-option-stay").click();
      await page.getByTestId("career-show-result").click();
      const results = page.getByTestId("competition-results");
      await call.or(results).waitFor();
      assert.equal(await call.count(), 0);
      assert.match(await results.locator("div[data-callup]").innerText(), /France[\s\S]*Called up/);
      await page.close();
    });

    await step("a Gold Cup resumes across languages and shows elimination before the season recap", async () => {
      const page = await browser.newPage({ viewport: { width: 320, height: 740 }, reducedMotion: "reduce" });
      await page.goto(`${BASE_URL}/pt/career`);
      await page.evaluate(save => localStorage.setItem("footsimu-career", save), await internationalSave("Canada", 11, 29));
      await page.reload();
      await page.getByTestId("career-resume").click();
      await page.getByTestId("career-option-stay").click();
      const tournament = page.getByTestId("career-tournament");
      const pt = require("../messages/pt.json").Career;
      const es = require("../messages/es.json").Career;
      assert.equal(await tournament.locator("h2").innerText(), `${pt.tournaments.gold} 2039`);
      await tournament.getByRole("button", { name: pt.tournamentPlay.simulate }).click();
      await page.goto(`${BASE_URL}/es/career`);
      assert.ok((await page.locator("[data-saved-player]").innerText()).includes(`${es.tournaments.gold} 2039`));
      await page.getByTestId("career-resume").click();
      assert.equal(await tournament.getAttribute("data-played"), "1");
      await tournament.getByRole("button", { name: es.tournamentPlay.skip }).click();
      assert.equal(await tournament.getAttribute("data-played"), "4");
      assert.ok((await tournament.innerText()).includes(es.tournamentPlay.lostPens));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await page.getByTestId("tournament-continue").click();
      const history = page.getByTestId("career-tournament-history");
      assert.ok((await history.innerText()).includes(`${es.tournaments.gold} 2039`));
      assert.equal(await history.locator("[data-cup-game]").count(), 4);
      await page.close();
    });

    await step("Stuttgart’s DFB-Pokal is celebrated in the recap and in season history", async () => {
      const page = await browser.newPage({ viewport: { width: 360, height: 780 }, reducedMotion: "reduce" });
      await watchCrests(page);
      await page.goto(`${BASE_URL}/en/career`);
      await page.getByTestId("career-start").click();
      await page.getByTestId("youth-next").click();
      await page.getByTestId("career-offer").first().waitFor();
      // Start just before the season. This draw wins the cup without winning the league.
      await page.evaluate(() => {
        const key = "footsimu-career";
        const save = JSON.parse(localStorage.getItem(key));
        Object.assign(save.setup, { seed: 3556, country: "Brazil", position: "ST", name: "Jorginho" });
        Object.assign(save, { age: 35, club: 134, league: "BL1", initialOvr: 77, until: 37, signed: 32,
          traits: { professionalism: 1, consistency: 6, adaptability: 8, durability: 11, timing: 11, longevity: 20 },
          decision: { kind: "continue", options: [{ kind: "stay" }] } });
        localStorage.setItem(key, JSON.stringify(save));
      });
      await page.reload();
      await page.getByTestId("career-resume").click();
      await page.getByTestId("career-option-stay").click();
      const titles = page.getByTestId("season-titles");
      await titles.waitFor();
      assert.equal(await titles.locator("li").count(), 1);
      assert.match(await titles.innerText(), /cup winners[\s\S]*DFB-Pokal[\s\S]*Stuttgart\s*1 – 0\s*Bayern/i);
      const position = await page.evaluate(() => {
        const year = JSON.parse(localStorage.getItem("footsimu-career")).blocks.at(-1).seasons.at(-1);
        return year.table.findIndex(row => row[0] === year.club) + 1;
      });
      assert.ok(position > 1);
      assert.ok((await page.getByTestId("club-record").innerText()).includes(`#${position}/18`));
      assert.equal(await titles.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
      assert.ok(await titles.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight && el.scrollWidth <= el.clientWidth));
      const results = page.getByTestId("competition-results");
      await results.locator("details:not([data-callup]) summary").click();
      assert.match(await results.innerText(), /Cup winners · Stuttgart/);
      assert.doesNotMatch(await results.innerText(), /League champions/);
      await continueSeason(page);
      assert.match(await page.getByTestId("career-live").innerText(), /Titles won: DFB-Pokal/);
      await page.getByTestId("view-seasons").click();
      assert.match(await page.getByTestId("career-result").innerText(), /1 title/);
      assert.match(await titles.innerText(), /DFB-Pokal/);
      await page.locator("[data-selected] button").click();
      assert.match(await page.getByTestId("season-detail").getByTestId("season-titles").innerText(), /DFB-Pokal/);
      await page.close();
    });

    await step("the career ledger shows each Real Madrid trophy on desktop and one per winning season on mobile", async () => {
      const page = await browser.newPage({ reducedMotion: "reduce" });
      await page.goto(`${BASE_URL}/en/career`);
      await page.getByTestId("career-start").click();
      await page.getByTestId("youth-next").click();
      await page.getByTestId("career-offer").first().waitFor();
      await page.evaluate(() => {
        const key = "footsimu-career";
        const save = JSON.parse(localStorage.getItem(key));
        const club = 86, league = "PD";
        const madrid = [club, 38, 26, 6, 6, 80, 32], barcelona = [81, 38, 26, 6, 6, 78, 35];
        Object.assign(save, { age: 32, club, league, signed: 28, until: 34,
          decision: { kind: "continue", options: [{ kind: "stay" }] },
          blocks: [0, 1, 2, 3].map(wins => ({ club, league, q: 87, loan: false, seasons: [{
            club, league, age: 28 + wins, ovr: 87, minutes: 0.5, apps: 18, goals: 4, assists: 9, cleanSheets: 0,
            place: wins === 3 ? 1 : 2, title: wins === 3, table: wins === 3 ? [madrid, barcelona] : [barcelona, madrid],
            promoted: false, relegated: false, loan: false, captain: false, value: 32300000,
            cups: ["Copa del Rey", "Champions League"].map((name, i) => ({
              name, winner: i < wins ? club : 81, apps: 3, goals: 1, assists: 1, cleanSheets: 0, games: [], topScorer: false,
            })),
          }] })),
        });
        const year = save.blocks[2].seasons[0];
        year.leagueStats = { apps: 12, goals: 2, assists: 7, cleanSheets: 0 };
        year.cups[1].games = [
          { round: 4, opponent: 81, gf: 1, ga: 1, won: false, leg: 1, appeared: false },
          { round: 4, opponent: 81, gf: 2, ga: 2, won: false, leg: 2, appeared: true,
            aggregate: { gf: 3, ga: 3, advanced: true } },
          { round: 2, opponent: 132, gf: 2, ga: 1, won: true },
        ];
        localStorage.setItem(key, JSON.stringify(save));
      });
      await page.reload();
      await page.getByTestId("career-resume").click();
      const rows = page.getByTestId("career-line");
      await rows.last().waitFor();
      const cups = ["Copa del Rey", "Champions League"];
      for (const [width, expected] of [[1152, [0, 1, 2, 3]], [390, [0, 1, 1, 1]], [320, [0, 1, 1, 1]]]) {
        await page.setViewportSize({ width, height: 800 });
        for (const [i, names] of [[], [cups[0]], cups, ["La Liga", ...cups]].entries()) {
          const row = rows.nth(i);
          const icons = row.locator('[data-icon="trophy"]');
          assert.equal(await icons.filter({ visible: true }).count(), expected[i]);
          assert.deepEqual(await icons.locator("title").allTextContents(), names);
          const label = await row.getAttribute("aria-label");
          for (const name of names) assert.ok(label.includes(name));
          assert.ok(await row.evaluate(el => el.children[1].scrollWidth <= el.children[1].clientWidth));
        }
      }
      await rows.nth(2).click();
      const detail = page.getByTestId("season-detail").getByTestId("season-titles");
      await detail.waitFor();
      assert.deepEqual(await detail.locator("strong").allTextContents(), cups);
      const tie = page.getByTestId("season-detail").getByTestId("competition-results").locator("details").last();
      await tie.locator("summary").click();
      const games = tie.locator("[data-cup-game]");
      assert.equal(await games.count(), 3);
      assert.match(await games.first().innerText(), /First leg · Did not play/);
      assert.match(await games.nth(1).innerText(), /Second leg/);
      assert.doesNotMatch((await games.allInnerTexts()).join(" "), /pens/);
      assert.match(await tie.getByTestId("cup-aggregate").innerText(), /Aggregate 3 – 3 \(pens\)\s*Advanced/);
      assert.ok(await tie.evaluate(el => el.scrollWidth <= el.clientWidth));
      await page.close();
    });

    await step("historical records across a loan, retirement and season history in EN/PT/ES", async () => {
      const page = await browser.newPage({ reducedMotion: "reduce" });
      await watchCrests(page);
      const id = name => page.getByTestId(name);
      const saved = () => page.evaluate(() => localStorage.getItem("footsimu-career"));
      await page.goto(`${BASE_URL}/en/career`);
      await id("career-start").click();
      await id("youth-next").click();
      await id("career-offer").first().waitFor();
      await page.evaluate(() => {
        const key = "footsimu-career";
        const state = JSON.parse(localStorage.getItem(key));
        Object.assign(state.setup, { seed: 81470352, name: "Mercier", number: 9, country: "Canada", position: "ST" });
        // The 14 goals on loan at Stuttgart belong to Stuttgart. United reach 253, then 268.
        const blocks = [6, 14, 17, 18, 23, 22, 25, 27, 20, 22, 23, 24, 26, 15].map((goals, i) => {
          const loan = i === 1, club = loan ? 134 : 360, league = loan ? "BL1" : "PL";
          const apps = loan ? 30 : 34, played = loan ? 34 : 38;
          const leagueStats = { apps, goals, assists: 5, cleanSheets: 0 };
          return { club, league, loan, q: 82, seasons: [{
            club, league, loan, age: 22 + i, ovr: 84, minutes: 0.85, ...leagueStats, leagueStats,
            international: { apps: 6, goals: i < 2 ? i : 3, assists: 1, cleanSheets: 0 },
            place: 2, title: false, promoted: false, relegated: false, captain: false, value: 24000000,
            table: [[loan ? 132 : 359, played, 25, 5, played - 30, 78, 32], [club, played, 22, 7, played - 29, 68, 39]],
          }] };
        });
        Object.assign(state, { age: 36, club: 360, league: "PL", loaned: true, blocks, retired: true, decision: null });
        localStorage.setItem(key, JSON.stringify(state));
      });

      async function checkRecord(row, status, ...values) {
        await row.waitFor();
        assert.equal(await row.getAttribute("data-status"), status);
        const text = await row.innerText();
        for (const value of values) assert.match(text, new RegExp(`\\b${value}\\b`));
      }
      const records = id("historical-records");
      const tabs = records.getByRole("tab");
      const active = records.getByRole("tab", { selected: true });
      const row = name => records.getByTestId("historical-row").filter({ hasText: name });
      const rooney = container => container.getByTestId("historical-moment").filter({ hasText: "Wayne Rooney" });
      for (const [lang, width] of [["en", 1280], ["pt", 320], ["es", 390]]) {
        await page.setViewportSize({ width, height: 780 });
        await page.goto(`${BASE_URL}/${lang}/career`);
        await id("career-resume").click();
        await id("career-end").waitFor();
        const before = await saved();
        assert.equal(await tabs.count(), 5);
        assert.match(await active.innerText(), /United/);
        assert.equal(await records.getByTestId("historical-row").count(), 2);
        await checkRecord(row("Wayne Rooney"), "broken", 268, 253);
        assert.equal(await records.getByRole("link").count(), 0);
        assert.equal(await row("Wayne Rooney").getByRole("progressbar").getAttribute("aria-valuenow"), "253");
        assert.ok((await records.locator("summary").innerText()).includes(
          lang === "en" ? "1 broken · 1 matched" : "1 superado · 1 igualado"));
        await active.press("ArrowRight");
        assert.match(await active.innerText(), /Stuttgart/);
        assert.equal(await row("Wayne Rooney").count(), 0);
        await checkRecord(row("Karl Allgöwer"), "chasing", 14, 166);
        await checkRecord(row("Hermann Ohlicher"), "chasing", 30, 460);
        await tabs.nth(2).click();
        await checkRecord(row("Jonathan David"), "equal", 37);
        await checkRecord(row("Atiba Hutchinson"), "chasing", 84, 105);
        assert.equal(await row("Atiba Hutchinson").getAttribute("data-close"), "true");
        assert.doesNotMatch(await row("Atiba Hutchinson").innerText(), /Within reach|Ao alcance|Al alcance|to match|para igualar/);
        assert.equal(await row("Atiba Hutchinson").getByRole("progressbar").getAttribute("aria-valuenow"), "84");
        await active.press("End");
        await checkRecord(row("Lionel Messi"), "chasing", 0, 8);
        assert.doesNotMatch(await row("Lionel Messi").innerText(), /to match|para igualar/);
        await active.press("ArrowLeft");
        assert.equal(await records.getByTestId("historical-row").count(), 2);
        assert.doesNotMatch(await records.innerText(), /Career\.|81470352/);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        await assertPrivate(page);

        await id("view-history").click();
        await records.getByRole("tabpanel").waitFor();
        assert.match(await active.innerText(), /United/);
        await checkRecord(row("Wayne Rooney"), "broken", 268, 253);
        const block = rooney(id("career-block"));
        await checkRecord(block, "broken", 268, 253);
        await id("career-prev").click();
        await checkRecord(block, "equal", 253);
        await id("career-prev").click();
        assert.equal(await block.count(), 0);
        await assertPrivate(page);

        await id("view-seasons").click();
        const selected = rooney(page.locator("[data-seasons]"));
        await checkRecord(selected, "broken", 268, 253);
        await id("career-result").nth(1).click();
        await checkRecord(selected, "equal", 253);
        await page.locator("[data-selected] button").click();
        await checkRecord(rooney(id("season-detail")), "equal", 253);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        assert.equal(await saved(), before);
      }
      await page.close();
    });

    await step("a Leverkusen renewal names former club Schalke on Dortmund’s rival badge", async () => {
      const page = await browser.newPage({ viewport: { width: 1152, height: 800 }, reducedMotion: "reduce" });
      await page.goto(`${BASE_URL}/en/career`);
      await page.getByTestId("career-start").click();
      await page.getByTestId("youth-next").click();
      await page.getByTestId("career-offer").first().waitFor();
      await page.evaluate(() => {
        const key = "footsimu-career";
        const state = JSON.parse(localStorage.getItem(key));
        const league = "BL1";
        const season = (club, age, ovr, minutes, apps, goals, assists) => ({
          club, league, q: club === 133 ? 63 : 80, loan: false, seasons: [{
            club, league, age, ovr, minutes, apps, goals, assists, cleanSheets: 0,
            place: 3, title: false, promoted: false, relegated: false, loan: false, captain: false, value: 52300000,
            table: [[132, 34, 26, 5, 3, 89, 25], [124, 34, 22, 6, 6, 72, 30], [club, 34, 20, 7, 7, 66, 34]],
            loyalty: age === 21 ? { departure: "transfer" } : undefined,
          }],
        });
        Object.assign(state.setup, { seed: 24, country: "Germany", position: "ST", name: "Jorginho", number: 9 });
        Object.assign(state, { age: 23, club: 131, league, until: 23, signed: 21,
          decision: { kind: "renew", options: [{ kind: "club", club: 132 }, { kind: "club", club: 124 }, { kind: "stay" }] },
          // Five productive seasons establish Fan favourite status at Schalke.
          blocks: [season(133, 16, 65, 0.7, 27, 17, 5), season(133, 17, 69, 0.8, 31, 20, 6),
            season(133, 18, 72, 0.8, 32, 21, 6), season(133, 19, 76, 0.8, 32, 18, 3), season(133, 20, 80, 0.9, 35, 20, 3),
            season(131, 21, 84, 0.5, 19, 14, 4), season(131, 22, 86, 0.73, 31, 13, 15)],
        });
        localStorage.setItem(key, JSON.stringify(state));
      });
      await page.reload();
      await page.getByTestId("career-resume").click();
      const offers = page.getByTestId("career-offer");
      const dortmund = offers.filter({ hasText: "Dortmund" });
      assert.equal(await dortmund.locator("[data-rival]").innerText(), "Rival of Schalke");
      assert.equal(await dortmund.locator("[data-fit]").innerText(), "Starter");
      assert.equal(await offers.filter({ hasText: "Bayern" }).locator("[data-fit]").innerText(), "Rotation");
      assert.equal(await offers.locator("[data-rival]").count(), 1);
      await page.setViewportSize({ width: 320, height: 800 });
      assert.ok(await dortmund.evaluate(el => el.scrollWidth <= el.clientWidth));
      await page.close();
    });

    await step("a derby transfer shows a compact badge before signing, then changes the farewell without rewriting the archive", async () => {
      const page = await browser.newPage({ viewport: { width: 360, height: 800 }, reducedMotion: "reduce" });
      await page.goto(`${BASE_URL}/en/career`);
      await page.getByTestId("career-start").click();
      await page.getByTestId("youth-next").click();
      await page.getByTestId("career-offer").first().waitFor();
      await page.evaluate(() => {
        const key = "footsimu-career";
        const state = JSON.parse(localStorage.getItem(key));
        const club = 1929, league = "PPL";
        Object.assign(state.setup, { seed: 12, position: "ST" });
        Object.assign(state, { age: 40, club, league, until: 41, signed: 37,
          decision: { kind: "transfer", options: [{ kind: "club", club: 2250 }, { kind: "club", club: 124 }, { kind: "stay" }] },
          blocks: Array.from({ length: 8 }, (_, i) => ({ club, league, q: 80, loan: false, seasons: [{
            club, league, age: 32 + i, ovr: 80, minutes: 0.9, apps: 34, goals: 33, assists: 14, cleanSheets: 0,
            place: 1, title: true, promoted: false, relegated: false, loan: false, captain: i >= 6, value: 2500000,
            table: [[club, 34, 26, 5, 3, 89, 25]],
          }] })),
        });
        localStorage.setItem(key, JSON.stringify(state));
      });
      await page.reload();
      await page.getByTestId("career-resume").click();
      const bid = page.getByTestId("career-offer").filter({ hasText: "Sporting" });
      assert.equal(await bid.locator("[data-rival]").innerText(), "Rival club");
      assert.equal(await page.locator("[data-rival]").count(), 1);
      assert.doesNotMatch(await bid.innerText(), /Benfica/);
      const terms = await page.locator("[data-offers] [data-term]").evaluateAll(els => els.map(el => el.getBoundingClientRect().top));
      assert.equal(terms.length, 2);
      assert.ok(Math.abs(terms[0] - terms[1]) < 1);
      assert.match(await page.getByTestId("career-header").innerText(), /Club legend/);
      await bid.click();
      const report = page.getByTestId("fan-report");
      assert.match(await report.innerText(), /Sporting.*Benfica/);
      assert.match(await report.innerText(), /boos/);
      assert.ok(await report.evaluate(el => el.scrollWidth <= el.clientWidth));
      await continueSeason(page);
      const end = page.getByTestId("career-end");
      assert.match(await end.locator("article").first().innerText(), /Public enemy/);
      assert.doesNotMatch(await end.innerText(), /Career\.fans|affinity/i);
      await page.getByTestId("view-seasons").click();
      await page.getByTestId("career-result").nth(1).click();
      await page.locator("[data-selected] button").click();
      assert.match(await page.getByTestId("season-detail").getByTestId("fan-report").innerText(), /Club legend/);
      await page.close();
    });

    await step("loan return names Tottenham as the parent club after a Stuttgart loan", async () => {
      const page = await browser.newPage();
      await watchCrests(page);
      await page.goto(`${BASE_URL}/en/career`);
      await page.getByTestId("career-start").click();
      await page.getByTestId("youth-next").click();
      await page.getByTestId("career-offer").first().waitFor();
      await page.evaluate(() => {
        const key = "footsimu-career";
        const save = JSON.parse(localStorage.getItem(key));
        Object.assign(save, { club: 134, league: "BL1", parent: 367, parentLeague: "PL",
          decision: { kind: "return", options: [{ kind: "club", club: 134 }, { kind: "stay" }] } });
        localStorage.setItem(key, JSON.stringify(save));
      });
      await page.reload();
      await page.getByTestId("career-resume").click();
      assert.match(await page.getByTestId("career-decision").locator("p").first().innerText(), /go back to Tottenham/i);
      assert.match(await page.getByTestId("career-option-stay").innerText(), /go back to Tottenham/i);
      assert.match(await page.getByTestId("career-offer").innerText(), /Stuttgart/i);
      await page.close();
    });

    await step("Canadian nationality, MLS academies and saved decision outcomes", async () => {
      const page = await browser.newPage({ viewport: { width: 360, height: 780 }, reducedMotion: "reduce" });
      await watchCrests(page);
      await page.goto(`${BASE_URL}/en/career`);
      await page.getByTestId("career-country").click();
      await page.getByRole("searchbox").fill("canad");
      await page.keyboard.press("Enter");
      assert.equal(await page.getByTestId("career-country").innerText(), "Canada");
      assert.doesNotMatch(await page.locator("[data-origin]").innerText(), /MLS/);
      await page.getByTestId("career-start").click();
      await page.getByTestId("youth-next").click();
      const offers = page.getByTestId("career-offer");
      await offers.first().waitFor();
      const national = page.getByTestId("career-national");
      assert.equal(await national.locator("strong").innerText(), "Canada");
      assert.equal(await national.locator('use[href$="#ca"]').count(), 1);
      assert.equal(await national.getAttribute("data-national"), "false");
      assert.deepEqual(await national.locator("dd").allTextContents(), ["0", "0", "0"]);
      assert.equal(await offers.filter({ hasText: "MLS" }).count(), 3);
      assert.match((await offers.allTextContents()).join(" "), /Vancouver|Toronto|Montréal/);
      assert.equal(await offers.locator("[data-term]").count(), 3);
      assert.doesNotMatch((await offers.allTextContents()).join(" "), /%/);
      assert.match(await offers.first().innerText(), /5 seasons/);
      await offers.first().click();
      await continueSeason(page);
      assert.match(await page.locator("[data-deal]").innerText(), /4 seasons/);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      for (const event of ["nutrition", "pain", "trainer", "position", "captain", "mentor"]) {
        await page.evaluate(event => {
          const state = JSON.parse(localStorage.getItem("footsimu-career"));
          state.blocks[0].seasons[0].international = { apps: 4, goals: 2, assists: 1, cleanSheets: 0 };
          state.decision = { kind: "event", event, options: [{kind:"accept"}, {kind:"decline"}] };
          localStorage.setItem("footsimu-career", JSON.stringify(state));
        }, event);
        await page.reload();
        await page.getByTestId("career-resume").click();
        await page.getByTestId("career-option-accept").waitFor();
        assert.equal(await national.getAttribute("data-national"), "true");
        assert.deepEqual(await national.locator("dd").allTextContents(), ["4", "2", "1"]);
        for (const choice of ["accept", "decline"]) {
          const image = page.getByTestId(`career-option-${choice}`).locator("img[data-event-art]");
          assert.equal(await image.getAttribute("src"), `/career-events/${event}-${choice}.webp`);
          assert.equal(await image.getAttribute("loading"), "lazy");
          await image.scrollIntoViewIfNeeded();
          assert.deepEqual(await image.evaluate(async img => {
            await img.decode();
            return [img.naturalWidth, img.naturalHeight];
          }), [600, 300]);
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        if (["position", "captain", "mentor"].includes(event)) continue;
        await page.getByTestId("career-option-accept").click();
        const card = page.getByTestId("event-reveal");
        await card.waitFor();
        assert.ok((await card.boundingBox()).width > 240);
        const saved = () => page.evaluate(() => localStorage.getItem("footsimu-career"));
        const committed = await saved();
        const state = JSON.parse(committed);
        assert.equal(state.setup.country, "Canada");
        if (event === "trainer") assert.match(await card.locator("[data-odds]").innerText(), /85%[\s\S]*15%/);
        assert.equal(state.league, "MLS");
        assert.equal(await card.getAttribute("data-event-result"), "pending");
        if (event === "pain") await card.getByRole("button").click();
        await card.locator("h3").waitFor();
        assert.equal(await card.getAttribute("data-event-result"), state.lastEvent.outcome);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        await card.getByRole("button").click();
        await page.getByTestId("career-decision").waitFor();
        assert.equal(await saved(), committed);
      }
      await page.close();
    });

    await step("a career on a phone: academy offers, a decision, the full table toggle, the player's row, resume after reload", async () => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      await watchCrests(page);
      await page.goto(`${BASE_URL}/en/career`);
      await page.getByTestId("career-name").fill("Silva");
      const guide = page.getByTestId("career-hero-how");
      assert.equal(await guide.locator("ol").isVisible(), false);
      await guide.locator("summary").click();
      assert.equal(await guide.locator("ol").isVisible(), true);
      await guide.locator("summary").click();
      const shirtNumber = page.getByTestId("career-number");
      assert.equal(await shirtNumber.getAttribute("maxlength"), "2");
      await shirtNumber.fill("");
      await shirtNumber.pressSequentially("a999");
      assert.equal(await shirtNumber.inputValue(), "99");
      await page.locator("[data-shirt] button").last().click();
      assert.equal(await shirtNumber.inputValue(), "1");
      await page.locator("[data-shirt] button").first().click();
      assert.equal(await shirtNumber.inputValue(), "99");
      await shirtNumber.fill("10");
      await page.getByTestId("career-foot-left").check();
      // The pitch map: 12 spots, a radio group, each named in full.
      assert.equal(await page.getByTestId("career-pitch").getByRole("radio").count(), 12);
      await tapSpot(page, "CAM");
      assert.equal(await page.getByRole("radio", { name: "Attacking midfielder" }).isChecked(), true);
      assert.equal(await page.getByTestId("career-position").innerText(), "Attacking midfielder");
      await page.keyboard.press("ArrowRight");
      assert.equal(await page.getByTestId("career-pos-CAM").isChecked(), false, "arrow keys move along the pitch's spots");
      await tapSpot(page, "CAM");

      await page.getByTestId("career-start").click();
      const youth = page.getByTestId("career-youth");
      await youth.waitFor();
      assert.equal(await page.getByTestId("career-offer").count(), 0);
      assert.equal(await youth.locator("tbody tr").count(), 3);
      const report = await youth.innerText();
      assert.doesNotMatch(report, /scout|potential|professionalism/i);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await page.reload();
      await page.getByTestId("career-resume").click();
      assert.equal(await youth.innerText(), report);
      const initial = await page.getByTestId("youth-ovr").textContent();
      await page.getByTestId("youth-next").click();
      const decision = page.getByTestId("career-decision");
      await decision.waitFor();
      assert.equal(await decision.getAttribute("data-kind"), "academy");
      const header = await page.getByTestId("career-header").innerText();
      assert.match(header, /Silva\s*No\. 10/);
      assert.match(header, /Attacking midfielder · Left-footed · Age 16/);
      assert.match(initial, /^OVR(5[5-9]|6[0-8])$/);
      assert.equal(await page.getByTestId("career-ovr").innerText(), initial.slice(3));
      assert.equal(await page.getByTestId("career-value").innerText(), "€100K");
      assert.equal(await page.getByTestId("career-offer").count(), 3);
      assert.equal(await page.getByTestId("career-scout").count(), 0);
      assert.doesNotMatch(await page.getByTestId("career-game").textContent(), /scout|potential/i);
      await page.getByTestId("career-offer").nth(2).click();
      const reveal = page.getByTestId("career-reveal");
      await reveal.waitFor();
      await assertGuides(page, false);
      assert.match(await reveal.innerText(), /AGE 16/i);
      const saved = () => page.evaluate(() => localStorage.getItem("footsimu-career"));
      const committed = await saved();
      assert.ok(JSON.parse(committed).rosters.PL.length);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      assert.equal(JSON.parse(committed).setup.speed, "intense");
      assert.equal(JSON.parse(committed).blocks[0].seasons.length, 1);
      await continueSeason(page);
      await reveal.waitFor({ state: "detached" });
      const { news, ...afterNews } = JSON.parse(await saved());
      assert.ok(news.countries.includes(news.clubCountry));
      assert.deepEqual(afterNews, JSON.parse(committed));
      assert.match(await page.getByTestId("career-live").innerText(), /^Age 16 at /);
      await page.getByTestId("view-seasons").click();
      const rows = page.getByTestId("career-result");
      const years = page.getByTestId("career-year");
      const count = await rows.count();
      await rows.first().click();
      const resultTable = page.locator("[data-standings]").getByTestId("career-table");
      assert.match(await resultTable.locator("caption").innerText(), /the season at age 16/);
      assert.equal(await resultTable.getByTestId("career-table-own").count(), 1);
      await page.locator("[data-standings] button").click();
      await page.getByTestId("season-detail").waitFor();
      assert.ok(await page.locator("[data-fixtures] li").count() > 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await page.getByTestId("view-play").click();
      await page.locator("[data-id-card]").click();
      assert.equal(await page.getByTestId("career-totals").count(), 1);
      await page.getByTestId("view-history").click();
      assert.equal(await years.count(), count);
      assert.equal(await years.count(), 1);
      assert.equal(await years.last().getAttribute("aria-pressed"), "true");
      await years.first().click();
      assert.equal(await years.first().getAttribute("aria-pressed"), "true");
      assert.match(await page.locator("[data-history]").innerText(), /Age 16/);
      const toggle = page.getByTestId("career-full-table").first();
      await toggle.click();
      await page.getByTestId("career-table").first().waitFor();
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      await toggle.click();
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      await toggle.focus();
      await page.keyboard.press("Enter");
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      const table = page.getByTestId("career-table").first();
      await table.waitFor();
      assert.match(await table.locator("caption").innerText(), /, the season at age 16/);
      const headers = (await table.locator("thead th:visible").allInnerTexts()).map((t) => t.trim());
      assert.deepEqual(headers, ["Pos", "Club", "Pts", "GD", "P"]);
      const own = table.getByTestId("career-table-own");
      assert.equal(await own.count(), 1);
      assert.match(await own.innerText(), /You/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no sideways scroll");
      await page.evaluate(() => {
        const legacy = JSON.parse(localStorage.getItem("footsimu-career"));
        legacy.setup.speed = "express";
        delete legacy.blocks[0].seasons[0].fixtures;
        delete legacy.blocks[0].seasons[0].leagues;
        localStorage.setItem("footsimu-career", JSON.stringify(legacy));
      });
      await page.reload();
      await page.getByTestId("career-resume").waitFor();
      // Starting over asks in the game's own modal, not a browser dialog: Escape keeps the saved career.
      page.once("dialog", () => assert.fail("no browser dialog"));
      const replace = page.getByTestId("career-replace");
      await page.getByTestId("career-start").click();
      await replace.waitFor();
      assert.match(await replace.innerText(), /Start a new career\?[\s\S]*saved at age 17/);
      const box = await replace.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 390, "the modal fits the phone");
      await page.keyboard.press("Escape");
      await replace.waitFor({ state: "hidden" });
      await page.getByTestId("career-start").click();
      await page.getByTestId("career-replace-keep").click();
      await page.getByTestId("career-line").click();
      assert.equal(JSON.parse(await saved()).setup.speed, "intense");
      assert.equal(await page.getByTestId("season-league").count(), 0);
      assert.match(await page.locator("[data-fixtures]").innerText(), /final standings/);
      assert.equal(await resultTable.count(), 1);
      await page.getByTestId("view-history").click();
      await assertGuides(page, false);
      assert.equal(await page.getByTestId("career-block").count(), 1);
      await context.close();
    });

    await step("starting over replaces a saved career only from the modal's confirm button", async () => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await page.goto(`${BASE_URL}/pt/career`);
      await page.getByTestId("career-start").click();
      await page.getByTestId("youth-next").click();
      await page.getByTestId("career-offer").first().click();
      await page.getByTestId("career-reveal").waitFor();
      const before = await page.evaluate(() => JSON.parse(localStorage.getItem("footsimu-career")).setup.seed);
      await page.reload();
      await page.getByTestId("career-start").click();
      const replace = page.getByTestId("career-replace");
      await replace.waitFor();
      assert.match(await replace.innerText(), /Começar uma nova carreira\?/);
      await page.mouse.click(5, 5);
      await replace.waitFor({ state: "hidden" });
      await page.getByTestId("career-start").click();
      await page.getByTestId("career-replace-confirm").click();
      await page.getByTestId("youth-next").click();
      await page.getByTestId("career-decision").waitFor();
      assert.equal(await page.getByTestId("career-decision").getAttribute("data-kind"), "academy");
      const after = await page.evaluate(() => JSON.parse(localStorage.getItem("footsimu-career")).setup.seed);
      assert.notEqual(after, before);
      await page.close();
    });

    await step("the player controls the recap and sees season-specific stats, rating changes and club results", async () => {
      const page = await browser.newPage();
      await watchCrests(page);
      await page.goto(`${BASE_URL}/en/career`);
      await page.getByTestId("career-country").click();
      await page.locator('[data-country="Portugal"]').click();
      await page.getByTestId("career-start").click();
      await page.getByTestId("youth-next").click();
      await page.getByTestId("career-offer").first().click();
      const recap = page.getByTestId("career-reveal");
      await recap.getByText(/Age 16/i).waitFor();
      const saved = () => page.evaluate(() => localStorage.getItem("footsimu-career"));
      const first = JSON.parse(await saved()).blocks[0].seasons[0];
      async function checkSeason(season, before) {
        assert.deepEqual(await page.getByTestId("season-stats").locator("dd").allTextContents(),
          [season.apps, season.goals, season.assists].map(String));
        const change = season.ovr - before;
        assert.equal(await page.getByTestId("career-delta").textContent(),
          change === 0 ? "No change" : change > 0 ? "+" + change : String(change));
        const [, , w, d, l, gf, ga] = season.table.find(row => row[0] === season.club);
        assert.deepEqual(await page.getByTestId("club-record").locator("dd").allTextContents(),
          [`#${season.place}/${season.table.length}`, 3 * w + d, w, d, l, gf - ga].map(String));
      }
      const run = page.getByTestId("career-run");
      await run.waitFor();
      const pause = run.getByTestId("career-pause");
      await pause.click();
      const initial = await run.locator("[data-run-head]").innerText();
      const stats = run.getByTestId("season-stats").locator("dd");
      const numbers = (await stats.allTextContents()).map(Number);
      assert.ok(numbers.length === 3 && numbers.every((n, i) => n >= 0 && n <= [first.apps, first.goals, first.assists][i]));
      await page.waitForTimeout(900);
      assert.equal(await run.locator("[data-run-head]").innerText(), initial);
      await pause.click();
      await page.waitForFunction(text => document.querySelector("[data-run-head]")?.innerText !== text, initial);
      await run.waitFor({ state: "detached" });
      await checkSeason(first, JSON.parse(await saved()).initialOvr);
      const feedback = recap.getByTestId("manager-feedback");
      assert.equal(await feedback.isVisible(), true);
      const manager = `${await recap.locator("[data-team] h3").textContent()} manager`;
      assert.equal(await feedback.locator("figcaption").textContent(), manager);
      const quote = await feedback.locator("blockquote").innerText();
      assert.ok(quote.length > 20);
      const cups = recap.getByTestId("competition-results");
      assert.match(await cups.innerText(), /Taça de Portugal/);
      const domestic = cups.locator("details:not([data-callup])").last();
      await domestic.locator("summary").click();
      assert.equal(await domestic.locator("[data-cup-game]").count(), first.cups.at(-1).games.length);
      await continueSeason(page);
      const choice = page.getByTestId("career-decision").locator("button").first();
      await choice.click();
      const outcome = page.getByTestId("event-reveal");
      if (await outcome.isVisible()) {
        await outcome.locator("h3").waitFor();
        await outcome.getByRole("button").click();
      }
      if (await choice.isVisible()) await choice.click();
      await recap.getByText(/Age 17/i).waitFor();
      const snapshot = await saved();
      const last = JSON.parse(snapshot).blocks[1].seasons[0];
      await page.getByTestId("career-show-result").click();
      await checkSeason(last, first.ovr);
      await continueSeason(page);
      await page.getByTestId("career-decision").waitFor();
      assert.equal(await recap.count(), 0);
      const lines = page.getByTestId("career-line");
      assert.equal(await lines.count(), 2);
      assert.ok((await page.getByTestId("career-ledger").boundingBox()).x > (await page.getByTestId("career-decision").boundingBox()).x);
      for (const [i, season] of [first, last].entries()) {
        const cells = await lines.nth(i).locator(":scope > *").allTextContents();
        assert.deepEqual([cells[0], ...cells.slice(2)], [season.age, season.ovr, season.apps, season.goals, season.assists].map(String));
      }
      await lines.first().click();
      await checkSeason(first, JSON.parse(await saved()).initialOvr);
      assert.equal(await page.getByTestId("manager-feedback").locator("figcaption").textContent(), manager);
      assert.equal(await page.getByTestId("manager-feedback").locator("blockquote").innerText(), quote);
      assert.equal(await page.getByTestId("career-year").count(), 0);
      assert.match(await page.getByTestId("career-table").locator("caption").innerText(), /age 16/);
      const panels = page.locator("[data-competition] > *");
      const sameHeight = async () => {
        const sizes = await panels.evaluateAll(nodes => nodes.map(n => n.offsetHeight));
        assert.equal(sizes.length, 2);
        assert.equal(sizes[0], sizes[1]);
      };
      await sameHeight();
      const scores = page.locator("[data-fixtures] li b");
      const score = ([,,, h, a]) => h + " – " + a;
      assert.deepEqual(await scores.allTextContents(), first.fixtures.filter(([,h,a]) => h === first.club || a === first.club).map(score));
      const day = first.fixtures.at(-1)[0];
      await page.locator("[data-fixtures] select").selectOption(String(day));
      await sameHeight();
      assert.deepEqual(await scores.allTextContents(), first.fixtures.filter(f => f[0] === day).map(score));
      const picker = page.getByTestId("season-league");
      assert.equal(await picker.locator("option").count(), 36);
      for (const code of ["EL2", "EL1", "ELC", "PL", "BSA"]) {
        await picker.selectOption(code);
        const league = first.leagues[code];
        if (code === "BSA") {
          const table = page.getByTestId("career-table");
          assert.equal(await table.locator("td[data-zone=c0]").count(), 7);
          assert.equal(await table.locator("td[data-zone=c2]").count(), 6);
        }
        assert.equal(await page.getByTestId("career-table-own").count(), 0);
        assert.equal(await page.locator("[data-standings] tbody tr").count(), league.table.length);
        assert.equal(await scores.count(), league.table.length / 2);
        assert.equal(await page.locator("[data-fixtures] select").inputValue(), "1");
        await sameHeight();
      }
      await picker.selectOption(first.league);
      assert.equal(await page.getByTestId("career-table-own").count(), 1);
      assert.equal(await saved(), snapshot);
      assert.equal(await page.getByTestId("view-seasons").innerText(), "Season history");
      await page.getByTestId("view-seasons").click();
      const rows = page.getByTestId("career-result");
      assert.equal(await rows.count(), 2);
      assert.equal(await rows.first().getAttribute("aria-pressed"), "true");
      for (const [i, year] of [last, first].entries()) {
        await rows.nth(i).click();
        assert.equal(await rows.nth(i).getAttribute("aria-pressed"), "true");
        assert.equal(await page.getByTestId("career-table").count(), 1);
        assert.match(await page.getByTestId("career-table").locator("caption").innerText(), new RegExp("age " + year.age));
      }
      await page.getByTestId("view-play").click();
      await page.getByTestId("career-ovr").click();
      assert.equal(await page.getByTestId("career-card-open").count(), 1);
      assert.equal(await page.getByTestId("career-year").count(), 2);
      assert.equal(await page.getByTestId("career-totals").locator("dd").first().innerText(), String(first.apps + last.apps));
      await checkSeason(last, first.ovr);
      await page.getByTestId("view-play").click();
      assert.equal(await page.getByTestId("career-ovr").innerText(), String(last.ovr));
      await page.getByRole("button", { name: "Career totals" }).click();
      assert.equal(await page.getByTestId("career-totals").locator("dd").first().innerText(), String(first.apps + last.apps));
      assert.equal(await saved(), snapshot);
      await page.close();
    });

    await step("retirement legacy and local card export in EN/PT/ES", async () => {
      // Resume one completed career across languages without relying on new storage.
      const { buildCareerData, careerDataVersion } = await import("../src/lib/career/buildData.ts");
      const { parseCareerData } = await import("../src/lib/career/data.ts");
      const { newCareer, choose } = await import("../src/lib/career/game.ts");
      const body = buildCareerData();
      const data = parseCareerData(body, careerDataVersion(body));
      let save = newCareer(data, { country: "Brazil", seed: 17, position: "LW", name: "Jorginho", number: 11, foot: "left", speed: "intense" });
      Object.assign(save, { initialOvr: 82, potential: 95, dynamicPotential: 95 });
      for (let i = 0; i < 60 && !save.retired; i++)
        save = choose(data, save, Math.max(0, save.decision.options.findIndex(o => o.kind === "stay")));
      assert.ok(save.retired);
      for (const year of save.blocks.flatMap(b => b.seasons)) delete year.expectedPlace;

      const page = await browser.newPage({ reducedMotion: "reduce" });
      await watchCrests(page);
      const id = name => page.getByTestId(name);
      await page.goto(`${BASE_URL}/en/career`);
      await page.evaluate(raw => localStorage.setItem("footsimu-career", raw), JSON.stringify(save));
      let score;
      for (const [lang, width] of [["en", 1280], ["pt", 320], ["es", 390]]) {
        await page.setViewportSize({ width, height: 740 });
        await page.goto(`${BASE_URL}/${lang}/career`);
        await id("career-resume").click();
        await id("career-legacy").waitFor();
        const value = Number(await id("legacy-score").textContent());
        assert.ok(Number.isInteger(value) && value > 0 && value <= 100);
        assert.equal((await id("legacy-score").textContent()).trim(), String(value));
        assert.equal((await page.locator("[data-score-ring]").innerText()).trim(), String(value));
        assert.doesNotMatch(await id("career-legacy").innerText(), /\/100/);
        assert.doesNotMatch(await page.locator("[data-score-ring]").innerText(), /OVR/);
        if (score !== undefined) assert.equal(value, score);
        score = value;
        assert.ok(await id("legacy-badges").locator("li").count());
        const breakdown = id("legacy-breakdown");
        await breakdown.locator("summary").click();
        const parts = await breakdown.locator("dd").allInnerTexts();
        assert.equal(parts.length, 8);
        assert.equal(parts.reduce((sum, part) => sum + parseInt(part, 10), 0), score);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        assert.doesNotMatch(await id("career-legacy").innerText(), /Career\.legacy/);
        await assertPrivate(page);
        const before = await page.evaluate(() => localStorage.getItem("footsimu-career"));
        await page.evaluate(supportsFiles => {
          window.shares = [];
          navigator.canShare = ({ files }) => supportsFiles && files?.length === 1;
          navigator.share = async ({ files }) => {
            window.shares.push(files ? files.map(f => [f.type, f.size]) : ["text"]);
            if (window.shares.length === 1) throw new DOMException("Cancelled", "AbortError");
            if (window.shares.length === 2) throw new DOMException("Unavailable", "NotSupportedError");
          };
        }, lang === "pt");
        await id("career-card-open").click();
        const dialog = id("career-card");
        const preview = id("career-card-preview");
        await preview.evaluate(img => img.decode());
        const peak = await page.locator("[data-final-player] [data-grade] strong").innerText();
        assert.match(peak, /^\d+$/);
        assert.match(await preview.getAttribute("alt"), new RegExp(`Jorginho.*${peak} OVR`));
        assert.doesNotMatch(await preview.getAttribute("alt"), /\/100/);
        assert.equal(await preview.getAttribute("src"), await id("career-card-download").getAttribute("href"));
        assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
        assert.equal(await page.evaluate(() => window.shares.length), 0);
        const share = id("career-card-share");
        assert.equal(await share.isVisible(), true);
        const xHref = await id("career-card-x").getAttribute("href");
        assert.match(xHref, /^https:\/\/x\.com\/intent\/post\?/);
        assert.match(decodeURIComponent(xHref), new RegExp(`footsimu\\.com/${lang}/career`));
        assert.match(decodeURIComponent(xHref), /@FootSimu/);
        assert.doesNotMatch(decodeURIComponent(xHref), /[—–]/);
        assert.equal(await id("career-card-copy").isVisible(), true);
        if (lang === "pt") {
          await share.click();
          assert.ok(await dialog.isVisible());
          assert.equal(await id("career-card-error").isVisible(), false);
          await share.click();
          assert.equal(await page.evaluate(() => window.shares.length), 3);
          assert.equal(await id("career-card-error").isVisible(), false);
        }

        const [file] = await Promise.all([page.waitForEvent("download"), id("career-card-download").click()]);
        assert.equal(file.suggestedFilename(), "footsimu-career.png");
        const png = await require("node:fs/promises").readFile(await file.path());
        assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
        if (lang === "pt") {
          await share.click();
          assert.equal((await page.evaluate(() => window.shares)).length, 4);
          assert.deepEqual(await page.evaluate(() => window.shares[3][0]), ["image/png", png.length]);
        }
        if (await dialog.isVisible()) await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        assert.equal(await page.evaluate(() => localStorage.getItem("footsimu-career")), before);
      }
      await page.close();
    });

    await step("fresh careers keep randomness private from setup to retirement in EN/PT/ES", async () => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await watchCrests(page);
      const firstSeed = await playThrough(page, "en");
      const first = await page.getByTestId("career-end").innerText();
      assert.match(first, /Career over/);
      assert.match(first, /Peak OVR\s*\d+/);
      const records = await page.evaluate(() => JSON.parse(localStorage.getItem("footsimu-career")).blocks.flatMap(b => b.seasons));
      await page.reload();
      await page.getByTestId("career-resume").click();
      await page.getByTestId("career-end").waitFor();
      const player = page.locator("[data-final-player]");
      assert.equal(await player.locator("[data-grade] strong").innerText(), String(Math.max(...records.map(s => s.ovr))));
      const peak = Math.max(...records.map(s => s.value));
      // Formatted by the browser's own ICU: Node's can write €3.0M where Chromium writes €3M.
      const expected = await page.evaluate(value => new Intl.NumberFormat("en", { style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 1 }).format(value), peak);
      assert.equal(await player.locator("[data-peak-value] strong").innerText(), expected);
      assert.equal(await page.locator("[data-final-head] > *").count(), 2);
      const medals = records.reduce((n, s) => n + Number(s.place === 1) + Number(!!s.tournament?.won) + s.cups.filter(c => c.winner === s.club).length, 0);
      assert.equal(await page.locator("[data-cabinet] li").count(), medals + records.flatMap(s => s.awards).length);
      const totals = rows => ["apps", "goals", "assists"].map(key => String(rows.reduce((sum, row) => sum + row[key], 0)));
      assert.deepEqual(await page.locator("[data-final-player] dd").allTextContents(), totals(records));
      const caps = records.flatMap(s => s.international ? [s.international] : []);
      assert.deepEqual(await page.getByTestId("career-national").locator("dd").allTextContents(), totals(caps));
      const clubs = [...new Set(records.map(s => s.club))];
      const cards = page.getByTestId("career-club-card");
      for (let i = 0; i < clubs.length; i++) {
        if (i && i % 3 === 0) await page.getByTestId("career-next-clubs").click();
        assert.ok(await cards.count() <= 3);
        assert.deepEqual(await cards.nth(i % 3).locator("dd").allTextContents(), totals(records.filter(s => s.club === clubs[i])));
      }
      if (clubs.length > 3) {
        assert.ok(await page.getByTestId("career-next-clubs").isDisabled());
        await page.getByTestId("career-previous-clubs").click();
      }
      await page.setViewportSize({ width: 320, height: 740 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await page.setViewportSize({ width: 1280, height: 900 });
      const table = page.getByTestId("career-table");
      await page.getByTestId("view-seasons").click();
      const cardsByAge = page.getByTestId("career-result");
      assert.equal(await cardsByAge.count(), 25);
      await page.setViewportSize({ width: 320, height: 740 });
      await cardsByAge.last().click();
      assert.match(await table.locator("caption").innerText(), /age 16/);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.getByTestId("view-history").click();
      const years = page.getByTestId("career-year");
      assert.equal(await years.count(), 25);
      assert.equal(await page.getByTestId("career-block").count(), 1);
      await page.getByTestId("career-prev").click();
      assert.equal(await years.nth(23).getAttribute("aria-pressed"), "true");
      await page.locator("[data-season-nav] select").selectOption("0");
      assert.equal(await years.first().getAttribute("aria-pressed"), "true");
      await page.setViewportSize({ width: 320, height: 740 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.getByTestId("career-full-table").first().click();
      const headers = (await table.first().locator("thead th:visible").allInnerTexts()).map((t) => t.trim());
      assert.deepEqual(headers, ["Pos", "Club", "P", "W", "D", "L", "GF", "GA", "GD", "Pts"]);
      await page.getByTestId("view-play").click();
      // A fixed retirement record covers repeat wins even in a trophyless random run.
      await page.evaluate(() => {
        const state = JSON.parse(localStorage.getItem("footsimu-career"));
        state.blocks.flatMap(b => b.seasons).forEach((season, i) => {
          season.title = i < 3;
          if (season.title) season.league = "BL1";
          // Save migration restores a missing medal from the archived winner.
          // Make the table agree with the three scripted wins, even after a real title.
          const row = season.table.findIndex(([id]) => id === season.club);
          const target = season.title ? 0 : Math.max(1, row);
          [season.table[row][0], season.table[target][0]] = [season.table[target][0], season.club];
          season.place = target + 1;
          season.awards = i === 2 ? [{ kind: "ballon" }, { kind: "scorer", competition: "BL1", goals: 24 }] : [];
        });
        localStorage.setItem("footsimu-career", JSON.stringify(state));
      });
      await page.reload();
      await page.getByTestId("career-resume").click();
      const plate = page.locator('[data-honour="BL1"]');
      await plate.hover();
      // Honours belong in the cabinet. Each club card ends with its playing stats.
      assert.ok(await cards.count() > 0);
      assert.equal(await cards.locator("[data-totals]:last-child").count(), await cards.count());
      assert.equal(await plate.innerText(), "3×");
      const panel = page.locator("[data-wins]:visible");
      assert.equal(await panel.locator("strong").innerText(), "Bundesliga");
      assert.equal(await panel.locator("li").count(), 3);
      assert.match(await panel.innerText(), /Season 3 · Age 18 · .+/);
      await page.locator('[data-honour="ballon"]').focus();
      assert.match(await panel.innerText(), /Ballon/);
      await page.keyboard.press("Escape");
      assert.equal(await panel.count(), 0);
      await page.locator('[data-honour="scorer"]').click();
      assert.match(await panel.innerText(), /24 goals/);
      for (const lang of ["en", "pt", "es"]) {
        await page.getByTestId("career-play-again").click();
        await page.getByTestId("career-setup").waitFor();
        await assertGuides(page, true);
        assert.notEqual(await playThrough(page, lang), firstSeed);
      }
      const badges = page.getByTestId("career-end").locator('img[src^="/badges/"]');
      const badge = badges.first();
      await badge.scrollIntoViewIfNeeded();
      await badge.evaluate(img => img.decode().catch(() => {}));
      assert.ok(await badge.evaluate(img => img.parentElement.innerText.trim().length > 0));
      if (blockCrests) {
        assert.ok(blocked > 0);
        assert.equal(loaded, 0);
      }
      if (process.env.E2E_REQUIRE_CRESTS === "1") {
        assert.ok(loaded > 0);
        await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="career-end"] img')].some(img => img.naturalWidth && img.style.opacity === "1"));
      }
      console.log({ loaded, blocked });
      await page.close();
    });
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
