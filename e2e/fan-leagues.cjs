// BASE_URL=http://localhost:3000 node e2e/fan-leagues.cjs
// Intercept every Fan Leagues request. Neither case writes a real point.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { FAN_LEAGUES, INITIAL_SEASON } = require("../src/config/fanLeagues.ts");
const { advance, EUROPE, SEASON_DAYS } = require("../src/lib/fanLeagues.ts");
const { monday, withWeeklyBonuses } = require("../src/lib/fanWeeks.ts");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const DAY = 86_400_000;
const countryNames = {
  ENG: "England", ESP: "Spain", GER: "Germany", ITA: "Italy",
  FRA: "France", POR: "Portugal", TUR: "Turkey", NED: "Netherlands",
  BRA: "Brazil", ARG: "Argentina", URU: "Uruguay", COL: "Colombia",
};
const clubById = new Map(FAN_LEAGUES.flatMap(l => l.clubs.map(c => [c.id, c])));
const cups = ["Champions League", "Europa League", "Conference League", "Libertadores", "Sudamericana"];
const southAmerican = cup => cup === "Libertadores" || cup === "Sudamericana";

async function check(browser, conflict) {
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: conflict ? { width: 390, height: 844 } : { width: 1280, height: 900 },
    reducedMotion: conflict ? "reduce" : "no-preference",
  });
  const day = 21_000;
  const now = (day + 0.5) * DAY;
  const previous = structuredClone(INITIAL_SEASON);
  previous.startDay = day - SEASON_DAYS;
  // Exactly one promotion and relegation per country, so any default league works.
  for (const [top, lower] of Object.values(previous.divisions)) {
    previous.points[top[0]] = 2;
    previous.points[lower[0]] = 1;
    previous.last[top[0]] = previous.last[lower[0]] = now - DAY;
  }
  const season = advance(previous);
  const state = { season, history: [previous], support: {}, lastCountry: null, networkFull: false, now };
  let networkRace = false;
  let weeklyAlreadyCounted = false;
  const claims = [];
  const [top, lower] = previous.divisions.ENG;
  const promoted = lower[0];
  const winner = conflict ? top[1] : promoted;
  // It is Thursday. The new season has changed the divisions since Monday.
  const start = monday(day);
  const scores = (when, ...points) => ({
    points: Object.fromEntries(points.map((n, i) => [top[i + 1], n])),
    last: Object.fromEntries(points.map((_, i) => [top[i + 1], when])),
  });
  // This week's 10/6 beats 63/50. Last week's champion hit 65/45, and
  // the rolling four-week window has since moved that club's target to 48.
  previous.weeks = {
    [start]: scores(now - DAY, 55, 63, 52, 12, 10, 7),
    [start - 7]: scores((start - 1) * DAY, 65, 50, 35, 9, 5, 4),
    [start - 14]: scores((start - 8) * DAY, 47, 50, 35, 9, 5, 4),
    [start - 21]: scores((start - 15) * DAY, 49, 50, 35, 9, 5, 4),
    [start - 28]: scores((start - 22) * DAY, 43, 50, 35, 9, 5, 4),
    [start - 35]: scores((start - 29) * DAY, 39, 50, 35, 9, 5, 4),
  };
  season.weeks = { [start]: { points: {}, last: {} } };
  await page.route("**/_vercel/insights/**", route => route.abort());
  await page.route("https://va.vercel-scripts.com/**", route => route.abort());
  await page.addInitScript(() => {
    window.fanEvents = () => (window.vaq ?? [])
      .filter(([type, event]) => type === "event" && event.name.startsWith("Fan Leagues "))
      .map(([, { name, data }]) => [name, data]);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => {} } });
    Object.defineProperty(navigator, "canShare", { value: () => true });
    Object.defineProperty(navigator, "share", { value: async payload => { window.fanInvite = payload; } });
  });
  await page.route("**/api/fan-leagues*", route => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: state });
    const claim = request.postDataJSON();
    claims.push(claim);
    const code = FAN_LEAGUES.find(l => l.clubs.some(c => c.id === claim.clubId)).country;
    // Normally we get the fifth spot. A competing browser can take it first.
    if (networkRace) {
      state.networkFull = true;
      return route.fulfill({ status: 429, json: { ...state, error: "network_limit" } });
    }
    // A different tab wins the English point on mobile. France is still available.
    const raced = conflict && code === "ENG" && !weeklyAlreadyCounted;
    const club = raced ? winner : claim.clubId;
    season.points[club] = 1;
    season.last[club] = now;
    if (!weeklyAlreadyCounted) {
      season.weeks[start].points[club] = 1;
      season.weeks[start].last[club] = now;
    }
    season.roundPoints ??= {};
    season.roundPoints[club] = [1];
    state.support[code] = { today: club, favorite: club, total: 1, streak: 1 };
    if (weeklyAlreadyCounted) state.support[code].weeklyCounted = false;
    state.lastCountry = code;
    if (raced) return route.fulfill({ status: 409, json: { ...state, error: "point_already_given" } });
    return route.fulfill({ json: state });
  });

  await page.goto(`${BASE_URL}/en/fan-leagues`);
  const rows = page.locator("tbody tr[data-club]");
  const order = () => rows.evaluateAll(items => items.map(row => Number(row.dataset.club)));
  const places = zone => rows.locator(`.fl-position[data-zone="${zone}"]`).evaluateAll(items => items.map(item => Number(item.textContent)));
  const heading = async (league, number) => {
    const title = await page.locator("#fl-league").textContent();
    assert.ok(title.includes(league), title);
    assert.match(title, new RegExp(`Season\\s+${number}\\b`, "i"));
  };
  const country = async code => {
    const picker = page.locator(".fl-country-picker:visible");
    if (await picker.count()) await picker.click();
    const menu = page.getByRole("group", { name: "Country", exact: true });
    await menu.getByRole("button", { name: countryNames[code], exact: true }).click();
    await rows.first().waitFor();
  };
  const backed = async id => {
    assert.equal(await page.locator(".fl-daily .fl-backed b").innerText(), clubById.get(id).shortName);
    assert.doesNotMatch(await page.locator(".fl-daily").textContent(), /No points available today/i);
    assert.equal(await rows.locator('button[aria-label^="Support"]').count(), 0, "no second point in this country");
  };
  await rows.first().waitFor();
  await country("ENG");
  await heading("Premier League", 2);
  const clock = page.locator(".fl-season-clock time");
  const initialTime = await clock.getAttribute("datetime");
  const remaining = Number(initialTime.match(/^PT(\d+)S$/)[1]);
  assert.ok(Math.abs(remaining - ((day + SEASON_DAYS) * DAY - now) / 1000) < 5);
  await page.waitForFunction(value => document.querySelector(".fl-season-clock time")?.dateTime !== value, initialTime, { timeout: 4000 });
  assert.deepEqual(await places("secondary"), [5, 6, 7, 8]);
  assert.deepEqual(await places("conference"), [9, 10, 11, 12]);
  assert.match(await page.locator(".fl-legend").textContent(), /Europa League/);
  const before = await order();
  assert.deepEqual(before, [...top.slice(0, -1), promoted], "the promoted club replaces the relegated one");
  const tiers = page.getByRole("group", { name: "Division" }).getByRole("button");
  await tiers.nth(1).click();
  assert.deepEqual(await order(), [top.at(-1), ...lower.slice(1)], "the relegated club starts in division two");
  assert.deepEqual(await places("down"), [22, 23, 24]);
  await tiers.nth(2).click();
  await heading("League One", 2);
  assert.deepEqual(await order(), season.divisions.ENG[2]);
  assert.deepEqual(await places("up"), [1, 2, 3]);
  assert.deepEqual(await places("down"), []);
  await tiers.first().click();

  const weekly = page.getByRole("button", { name: "This week", exact: true });
  const seasonTab = page.getByRole("button", { name: "Season", exact: true });
  assert.match(await page.locator(".fl-week-link").textContent(), /Top 5/);
  await weekly.click();
  assert.match(await page.locator(".fl-week-prize").textContent(), /\+10 season points/);
  assert.equal(await page.locator(".fl-week-prize strong b").textContent(), "1.5×");
  assert.match(await page.locator(".fl-milestone").textContent(), /2 more points to reach 200% · \+12 season points/);
  assert.match(await page.locator(".fl-week-minimum").textContent(), /Minimum target · 6 Pts/);
  assert.deepEqual((await order()).slice(0, 6), [top[5], top[3], top[4], top[2], top[6], top[1]]);
  assert.equal(await rows.first().locator("strong").innerText(), "10");
  assert.equal(await rows.first().locator(".fl-performance").innerText(), "166.7%");
  assert.deepEqual((await rows.locator(".fl-target").allTextContents()).slice(0, 6), ["6", "35", "9", "50", "6", "48"]);
  assert.deepEqual(await rows.locator(".fl-projection b").allTextContents(), ["+10", "+7", "+5", "+3", "+2", "Target reward +1"]);
  assert.equal(await rows.locator(".fl-position[data-zone]").count(), 1);
  assert.deepEqual(await places("leader"), [1]);
  const weekTime = await page.locator(".fl-week-clock time").getAttribute("datetime");
  const seasonTime = await clock.getAttribute("datetime");
  const seconds = value => Number(value.match(/^PT(\d+)S$/)[1]);
  assert.ok(Math.abs(seconds(seasonTime) - seconds(weekTime) - (day + SEASON_DAYS - start - 7) * 86400) < 3);
  const award = page.locator(".fl-week-winner");
  assert.equal(await award.locator("strong").textContent(), clubById.get(top[1]).shortName);
  assert.match(await award.textContent(), /65 Pts/);
  assert.match(await award.textContent(), /144\.4%/);
  assert.match(await award.textContent(), /\+28 season points/);
  await award.getByRole("button", { name: "Share celebration" }).click();
  const celebration = page.locator(".fl-invitation");
  const caption = await celebration.locator(".fl-caption").innerText();
  assert.match(caption, /Club of the Week[\s\S]*Bonus earned · \+28 season points/);
  assert.doesNotMatch(caption, /#\d|\d\/\d|%/);
  await celebration.getByRole("button", { name: "Share celebration" }).click();
  const victory = await page.evaluate(() => window.fanInvite);
  assert.equal(victory.url, `${BASE_URL}/en/fan-leagues/club/${top[1]}?winner=${start - 7}`);
  assert.ok(victory.text.includes(clubById.get(top[1]).shortName));
  assert.match(victory.text, /\+28 season points/);
  await page.keyboard.press("Escape");
  await rows.first().locator(".fl-name").click();
  assert.match(await page.locator(".fl-rally").innerText(), /2 more points to reach 200%/i);
  assert.match(await page.locator(".fl-rally-prize").textContent(), /\+12 season points/);
  assert.equal(await page.locator(".fl-celebrate").count(), 0, "only last week's winner can celebrate");
  await page.keyboard.press("Escape");
  await rows.nth(1).locator(".fl-name").click();
  assert.match(await page.locator(".fl-club-stats").innerText(), /#2\b/);
  assert.match(await page.locator(".fl-rally").innerText(), /7 more points could put us in first place/i);
  assert.doesNotMatch(await page.locator(".fl-rally").innerText(), /#\d|\d\/\d|%/);
  assert.match(await page.locator(".fl-rally").innerText(), /2nd this week, 52 of 35 target/);
  assert.match(await page.locator(".fl-rally-prize").textContent(), /Win the week.*\+50 season points/);
  await page.keyboard.press("Escape");
  await rows.nth(5).locator(".fl-name").click();
  assert.match(await page.locator(".fl-target-progress").innerText(), /Target reached.*1 season point secured/i);
  assert.match(await page.locator(".fl-rally").innerText(), /2 more points could put us in the Top 5/i);
  assert.match(await page.locator(".fl-rally-prize").textContent(), /Reach the Top 5.*\+2 season points/);
  assert.equal(await page.locator(".fl-celebrate").count(), 1, "last week's winner keeps the celebration");
  await page.keyboard.press("Escape");
  await rows.nth(6).locator(".fl-name").click();
  assert.match(await page.locator(".fl-target-progress").innerText(), /6 more points to secure 1 season point/i);
  assert.match(await page.locator(".fl-rally").innerText(), /6 more points to hit our target/i);
  assert.match(await page.locator(".fl-rally-prize").textContent(), /Target reward.*\+1 season point/);
  await page.keyboard.press("Escape");
  await tiers.nth(1).click();
  assert.equal(await award.count(), 0);
  assert.match(await page.locator(".fl-week-prize").textContent(), /Top 5 bonuses.*first point of the week/);
  assert.equal(await rows.locator(".fl-projection b").count(), 0);
  assert.ok((await order()).includes(promoted), "weekly table retains the Monday divisions");
  assert.deepEqual(await places("leader"), []);
  await tiers.first().click();
  await seasonTab.click();
  assert.deepEqual(await order(), before);
  const target = page.locator(`tbody tr[data-club="${promoted}"]`);
  assert.equal(await target.locator("strong").innerText(), "0");
  await target.getByRole("button").first().click();
  const confirm = page.locator("dialog[open]").getByRole("button", { name: "Give +1 point" });
  await confirm.waitFor();
  assert.equal(claims.length, 0, "selecting a club does not spend the point");
  await confirm.click();

  await page.locator(`tbody tr:first-child[data-club="${winner}"][data-mine="true"]`).waitFor({ state: "attached" });
  assert.deepEqual(claims, [{ clubId: promoted, season: 2, day }]);
  assert.deepEqual(await order(), [winner, ...before.filter(id => id !== winner)]);
  assert.equal(await rows.first().locator("strong").innerText(), "1");
  if (conflict) assert.equal(await target.locator("strong").innerText(), "0", "no phantom point on conflict");
  await page.keyboard.press("Escape");
  await backed(winner);
  await weekly.click();
  if (!conflict) await tiers.nth(1).click();
  const weeklyPoints = await page.locator(`tbody tr[data-club="${winner}"] strong`).innerText();
  assert.equal(weeklyPoints, conflict ? "56" : "1", "same daily point in the weekly and season standings");
  await tiers.first().click();
  await seasonTab.click();
  if (!conflict) {
    const club = clubById.get(winner);
    await page.locator(".fl-daily .fl-invite").click();
    const share = page.locator(".fl-invitation");
    await share.locator(".fl-preview img").waitFor();
    await share.getByRole("button", { name: "Share invite" }).click();
    const invite = await page.evaluate(() => window.fanInvite);
    assert.ok(invite.text.includes(club.shortName));
    assert.match(invite.text, /Fan Leagues/);
    assert.equal(invite.url, `${BASE_URL}/en/fan-leagues/club/${winner}?rally=auto&v=${Math.floor(now / 60000)}`);
    assert.equal(invite.text, await share.locator(".fl-caption").textContent());
    await share.getByRole("button", { name: "Copy link" }).click();
    // Exercise the actual links without opening third-party sites or saving files.
    await share.evaluate(el => el.addEventListener("click", e => {
      if (e.target.closest("a")) e.preventDefault();
    }));
    await share.getByRole("link", { name: "WhatsApp" }).click();
    await share.getByRole("link", { name: "X", exact: true }).click();
    await share.getByRole("button", { name: "Story" }).click();
    await page.waitForFunction(() => document.querySelector(".fl-preview img")?.naturalHeight === 1920);
    await share.getByRole("button", { name: "Share image" }).click();
    await share.getByRole("link", { name: "Download" }).click();
    const events = await page.evaluate(() => window.fanEvents());
    assert.deepEqual(events, [
      ["Fan Leagues Share", { channel: "native", locale: "en", clubId: top[1], rally: "winner", format: "link" }],
      ...["native", "copy", "whatsapp", "x", "image", "download"].map(channel => ["Fan Leagues Share", {
        channel, locale: "en", clubId: winner, rally: "auto", format: ["image", "download"].includes(channel) ? "story" : "link",
      }]),
    ]);
    assert.ok((await share.getByRole("link", { name: "WhatsApp" }).getAttribute("href")).includes(encodeURIComponent(invite.url)));
    await page.keyboard.press("Escape");
  }
  await tiers.nth(1).click();
  await backed(winner);
  await rows.first().getByRole("button").first().click();
  await page.locator("dialog[open]").waitFor();
  assert.equal(await confirm.count(), 0, "the daily point covers Division 2");
  await page.keyboard.press("Escape");
  await tiers.nth(2).click();
  await backed(winner);
  await rows.first().getByRole("button").first().click();
  await page.locator("dialog[open]").waitFor();
  assert.equal(await confirm.count(), 0, "the daily point also covers Division 3");
  await page.keyboard.press("Escape");
  await tiers.first().click();
  await page.getByRole("button", { name: "Past seasons", exact: true }).click();
  await page.getByRole("button", { name: "Season 1 · Final table" }).click();
  await heading("Premier League", 1);
  assert.equal(await weekly.count(), 0);
  assert.equal(await clock.count(), 0, "completed seasons do not have a countdown");
  assert.deepEqual(await order(), top, "the original table remains available after relegation");
  await tiers.nth(1).click();
  await heading("Championship", 1);
  assert.deepEqual(await order(), lower);
  await page.getByRole("button", { name: "Current season", exact: true }).click();
  await heading("Championship", 2);
  assert.ok(!(await order()).includes(promoted));
  await tiers.first().click();
  assert.equal((await order())[0], winner);

  // A fifth supporter keeps their place across every country, with a point in each.
  for (const { country: code, names } of FAN_LEAGUES) {
    if (code === "ENG") continue;
    await country(code);
    await heading(names[0], 2);
    assert.equal(await page.locator(".fl-daily .fl-ticket").count(), 1);
    assert.equal(await rows.locator('[data-mine="true"]').count(), 0);
    const legend = await page.locator(".fl-legend").textContent();
    if (EUROPE.includes(code)) {
      assert.deepEqual(await places("qualified"), [1, 2, 3, 4]);
      assert.deepEqual(await places("secondary"), [5, 6, 7, 8]);
      assert.deepEqual(await places("conference"), [9, 10, 11, 12]);
      assert.match(legend, /Conference League/);
    } else {
      const ranks = code === "BRA" || code === "ARG" ? [1, 2, 3, 4, 5] : [1, 2, 3];
      assert.deepEqual(await places("qualified"), ranks);
      assert.deepEqual(await places("secondary"), ranks.map(rank => rank + ranks.length));
      assert.match(legend, /Libertadores/);
      assert.match(legend, /Sudamericana/);
    }
  }
  await country("BRA");
  assert.deepEqual(await places("down"), [17, 18, 19, 20]);
  await tiers.nth(1).click();
  await heading("Brasileirão Série B", 2);
  assert.deepEqual(await places("up"), [1, 2, 3, 4]);
  assert.deepEqual(await places("down"), [17, 18, 19, 20]);
  await tiers.nth(2).click();
  await heading("Brasileirão Série C", 2);
  assert.deepEqual(await places("up"), [1, 2, 3, 4]);
  assert.deepEqual(await places("down"), []);
  await weekly.click();
  assert.deepEqual(await order(), season.divisions.BRA[2]);
  await seasonTab.click();
  assert.equal(claims.length, 1);
  await tiers.first().click();
  await country("FRA");
  const french = season.divisions.FRA[0][0];
  await page.locator(`tbody tr[data-club="${french}"]`).getByRole("button", { name: /^Support ·/ }).click();
  await confirm.click();
  await page.locator("tbody tr[data-mine=true]").waitFor({ state: "attached" });
  await page.keyboard.press("Escape");
  await backed(french);
  assert.deepEqual(claims[1], { clubId: french, season: 2, day });
  await country("ENG");
  await backed(winner);
  await country("FRA");
  await backed(french);

  const cupTabs = page.locator(".fl-cup-tabs button");
  const roundTabs = page.locator(".fl-round-tabs button");
  const ties = page.locator(".fl-cup-grid .fl-tie");
  const entrants = ties.locator(".fl-contender");
  await page.locator(".fl-cup-switch").click();
  assert.deepEqual(await cupTabs.allTextContents(), cups);
  for (const [i, cup] of cups.entries()) {
    const count = southAmerican(cup) ? 16 : 32;
    await cupTabs.nth(i).click();
    assert.equal(await roundTabs.count(), Math.log2(count));
    assert.equal(await ties.count(), count / 2);
    assert.equal(await entrants.count(), count);
    assert.match(await roundTabs.first().textContent(), new RegExp(`Round of ${count}`));
    if (i === 0) {
      const mine = ties.locator('.fl-contender[data-mine="true"]').filter({ hasText: clubById.get(french).shortName });
      assert.equal(await mine.locator(".fl-team-label").textContent(), clubById.get(french).shortName);
      assert.equal(await mine.locator("b").textContent(), "1");
    }
    await roundTabs.last().click();
    assert.equal(await ties.count(), 1);
    assert.equal(await ties.locator(".fl-tbd").count(), 2);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  await country("ENG");
  await backed(winner);
  // Enter the last day directly, without first navigating through the bracket.
  Object.assign(state, { now: now + (SEASON_DAYS - 1) * DAY, support: {}, lastCountry: null });
  await page.reload();
  await rows.first().waitFor();
  await page.locator(".fl-cup-switch").click();
  await page.waitForFunction(() => {
    const strip = document.querySelector(".fl-round-tabs");
    const tab = strip?.lastElementChild;
    if (!tab || tab.dataset.stage !== "live" || tab.getAttribute("aria-pressed") !== "true") return false;
    const { left, right } = tab.getBoundingClientRect();
    const box = strip.getBoundingClientRect();
    return left >= box.left - 1 && right <= box.right + 1;
  });
  assert.equal(await entrants.count(), 2);
  await entrants.first().click();
  assert.match(await page.locator(".fl-also").innerText(), /Champions League/);
  await page.keyboard.press("Escape");
  Object.assign(state, { season: advance(season), history: [season, previous], now: now + SEASON_DAYS * DAY });
  await page.reload();
  await rows.first().waitFor();
  await page.getByRole("button", { name: "Past seasons", exact: true }).click();
  await page.getByRole("button", { name: "Season 2 · Final table" }).click();
  await page.locator(".fl-cup-switch").click();
  await page.locator(".fl-champion").waitFor();
  await entrants.first().click();
  assert.equal(await confirm.count(), 0, "past cup results cannot receive points");
  await page.keyboard.press("Escape");
  // Revisit season one as a live season. The cups show provisional league places only.
  Object.assign(state, { season: previous, history: [], now: now - SEASON_DAYS * DAY, lastCountry: null, support: {} });
  await page.reload();
  await rows.first().waitFor();
  await page.locator(".fl-cup-switch").click();
  for (const [i, cup] of cups.entries()) {
    await cupTabs.nth(i).click();
    assert.match(await page.locator(".fl-cup-info").textContent(), /Starts in Season 2/);
    assert.equal(await roundTabs.count(), 0);
    assert.equal(await ties.count(), southAmerican(cup) ? 4 : 8);
    assert.equal(await entrants.count(), southAmerican(cup) ? 16 : 32);
    if (cup === "Sudamericana") {
      const positions = await ties.evaluateAll(cards => cards.map(card =>
        [...card.querySelectorAll(".fl-position")].map(el => Number(el.textContent))));
      assert.deepEqual(positions, [[6, 7, 8, 9, 10], [6, 7, 8, 9, 10], [4, 5, 6], [4, 5, 6]]);
    }
  }
  // A forwarded invitation must target the right team before any point is spent.
  const landing = `/en/fan-leagues/club/${promoted}`;
  await page.goto(BASE_URL + landing + (conflict ? "?rally=auto&v=123" : ""));
  await confirm.waitFor();
  assert.equal(await page.locator(".fl-selection h2").textContent(), clubById.get(promoted).shortName);
  await heading("Championship", 1);
  const socialImage = await page.locator('meta[property="og:image"]').first().getAttribute("content");
  assert.equal(new URL(socialImage).pathname, landing + "/opengraph-image");
  assert.equal(await page.locator('meta[name="twitter:image"]').first().getAttribute("content"), socialImage);
  assert.equal(new URL(await page.locator('link[rel="canonical"]').first().getAttribute("href")).pathname, "/en/fan-leagues");
  assert.match(await page.locator('meta[name="robots"]').first().getAttribute("content"), /noindex/);
  assert.equal(claims.length, 2, "opening an invite does not award a point");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);

  if (conflict) await page.waitForFunction(() => window.fanEvents().length > 0);
  assert.deepEqual(await page.evaluate(() => window.fanEvents()),
    conflict ? [["Fan Leagues Rally Arrival", { locale: "en", clubId: promoted, rally: "auto" }]] : []);

  // The last slot goes to another supporter while our confirmation dialog is open.
  networkRace = true;
  const limited = /No points available today/i;
  const daily = page.locator(".fl-daily");
  const dialog = page.locator("dialog[open]");
  await confirm.click();
  await dialog.getByText(limited).waitFor();
  assert.equal(await confirm.count(), 0);
  assert.equal(await dialog.locator(".fl-error, .fl-sent").count(), 0);
  assert.equal(await dialog.locator("time").count(), 1);
  await page.keyboard.press("Escape");
  await daily.getByText(limited).waitFor();
  assert.match(await daily.textContent(), /give points again at midnight UTC/);
  assert.doesNotMatch(await daily.textContent(), /England/);
  assert.equal(await rows.locator('button[aria-label^="Support"]').count(), 0);
  assert.equal(await page.locator('tbody tr[data-mine="true"]').count(), 0);
  const initialReset = await daily.locator("time").getAttribute("datetime");
  const resetSeconds = Number(initialReset.match(/^PT(\d+)S$/)[1]);
  assert.ok(Math.abs(resetSeconds - (DAY - state.now % DAY) / 1000) < 5, "reset at server midnight UTC");
  await page.waitForFunction(value => document.querySelector(".fl-daily time")?.dateTime !== value, initialReset, { timeout: 4000 });
  await tiers.first().click();
  await daily.getByText(limited).waitFor();
  assert.equal(await rows.locator('button[aria-label^="Support"]').count(), 0);
  // A sixth supporter cannot get a point by switching to another league.
  for (const { country: code } of FAN_LEAGUES) {
    if (code === "ENG") continue;
    await country(code);
    await daily.getByText(limited).waitFor();
    assert.equal(await daily.locator(".fl-ticket").count(), 0);
    assert.equal(await rows.locator('button[aria-label^="Support"]').count(), 0);
  }
  await rows.first().getByRole("button").first().click();
  await dialog.getByText(limited).waitFor();
  assert.equal(await confirm.count(), 0);
  await page.keyboard.press("Escape");

  // A fresh visit already knows the limit, then unlocks automatically at midnight.
  const midnight = (previous.startDay + 1) * DAY;
  state.now = midnight - 2000;
  await page.goto(`${BASE_URL}/en/fan-leagues`, { waitUntil: "domcontentloaded" });
  await daily.getByText(limited).waitFor();
  Object.assign(state, { now: midnight, networkFull: false });
  await daily.locator(".fl-ticket").waitFor({ timeout: 6000 });
  assert.ok(await rows.locator('button[aria-label^="Support"]').count() > 0);
  assert.equal(claims.length, 3, "the reset never retries the rejected point");

  // A second browser can help the season after its network's weekly point was counted.
  networkRace = false;
  weeklyAlreadyCounted = true;
  Object.assign(state, { now, season, history: [previous], support: {}, lastCountry: "ENG" });
  await page.reload();
  await weekly.click();
  const leader = page.locator(`tr[data-club="${top[5]}"]`);
  await leader.locator(".fl-name").click();
  await confirm.click();
  const notice = dialog.locator(".fl-weekly-notice");
  await notice.waitFor();
  assert.match(await notice.textContent(), /\+1 season point.*weekly score stays the same/);
  assert.equal(await dialog.locator(".fl-club-crest b").count(), 0);
  assert.equal(await leader.locator("strong").innerText(), "10");
  await page.keyboard.press("Escape");
  await seasonTab.click();
  assert.equal(await leader.locator("strong").innerText(), "1");
  await page.reload();
  await leader.locator(".fl-name").click();
  await notice.waitFor();
  await page.keyboard.press("Escape");
  await page.locator(`tr[data-club="${top[4]}"] .fl-name`).click();
  assert.equal(await notice.count(), 0);
  await page.keyboard.press("Escape");

  // A completed award appears in the domestic total, never in the new race or supporter share.
  const paid = structuredClone(INITIAL_SEASON);
  paid.startDay = start - 14;
  paid.points = { [top[0]]: 6, [top[1]]: 4 };
  paid.last = { [top[0]]: (start - 8) * DAY, [top[1]]: (start - 1) * DAY };
  paid.weeks = { [start - 7]: { points: { [top[1]]: 4 }, last: { [top[1]]: paid.last[top[1]] } } };
  Object.assign(state, { now, season: withWeeklyBonuses(paid, undefined, day), history: [], support: {} });
  await page.reload();
  const champion = page.locator(`tr[data-club="${top[1]}"]`);
  await champion.locator(".fl-season-bonus").waitFor();
  assert.equal(await champion.locator("strong").innerText(), "8");
  assert.equal(await champion.locator(".fl-share").textContent(), "40%");
  await champion.locator(".fl-name").click();
  assert.equal(await page.locator(".fl-bonus-split").textContent(), "4 from fans + 4 bonus");
  await page.keyboard.press("Escape");
  await weekly.click();
  assert.equal(await champion.locator("strong").innerText(), "0");
  assert.equal(await page.locator(".fl-season-bonus").count(), 0);
  assert.equal(await award.locator("strong").textContent(), clubById.get(top[1]).shortName);
  await page.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await check(browser, false);
    await check(browser, true);
    console.log("fan-leagues e2e: ok");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
