import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { NextRequest } from "next/server.js";
import { GET, POST } from "../app/api/fan-leagues/route.ts";
import { INITIAL_SEASON } from "../config/fanLeagues.ts";
import { advance, COUNTRIES, SEASON_DAYS } from "./fanLeagues.ts";
import type { FanState } from "./fanLeagueState.ts";
import { fanCardState, fanState } from "./fanLeagueStore.ts";
import { homeFanMoments } from "./homeFanMoments.ts";
import { monday, weeklyRanking, weekTable, weekWinner } from "./fanWeeks.ts";

const origin = "https://footsimu.com";
const url = origin + "/api/fan-leagues";
const dayMs = 86400000;
const club = INITIAL_SEASON.divisions.ESP[1][0]!;
const rival = INITIAL_SEASON.divisions.ESP[0][0]!;
const english = INITIAL_SEASON.divisions.ENG[0][0]!;
const brazilian = INITIAL_SEASON.divisions.BRA[0][0]!;
const first = { clubId: club, season: 1, day: 21234 };
const get = (cookie = "", headers = {}) => GET(new NextRequest(url, { headers: { cookie, ...headers } }));
const cookieOf = (response: Response) => response.headers.get("set-cookie")!.split(";")[0]!;
const state = async (cookie: string): Promise<FanState> => (await get(cookie)).json();
const post = (cookie: string, body: unknown, headers = {}) => POST(new NextRequest(url, {
  method: "POST",
  headers: { cookie, origin, "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
}));

beforeEach(() => {
  // Each test file runs in its own Node process. Never touch a configured database.
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  Object.assign(process.env, { NODE_ENV: "development" });
});

test("reserve IDs cannot receive points", async () => {
  const cookie = cookieOf(await get());
  for (const clubId of [131858, 901000008, 10597]) {
    assert.equal((await post(cookie, { ...first, clubId })).status, 400);
  }
});

test("one point per country per UTC day across both tiers, with independent streaks and cup rounds", async t => {
  let now = (first.day + 1) * dayMs - 2;
  t.mock.method(Date, "now", () => now);
  const response = await get();
  assert.match(response.headers.get("cache-control")!, /private, no-store/);
  for (const flag of ["HttpOnly", "Secure", "SameSite=lax", "Path=/api/fan-leagues", "Max-Age=31536000"]) {
    assert.ok(response.headers.get("set-cookie")!.includes(flag));
  }
  const alice = cookieOf(response);
  const bob = cookieOf(await get());
  assert.notEqual(alice, bob);
  assert.equal((await post(alice, { ...first, day: first.day - 1 })).status, 409);
  assert.deepEqual(await state(alice), {
    now, season: INITIAL_SEASON, history: [], support: {}, networkFull: false, networkLimited: [], lastCountry: null,
  });

  const [support, duplicate] = await Promise.all([post(alice, first), post(alice, { ...first, clubId: rival })]);
  assert.equal(support.status, 200);
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), { ...await support.json(), error: "point_already_given" });
  assert.deepEqual((await state(bob)).support, {});
  now++;
  const sameClub = await post(bob, first);
  assert.equal(sameClub.status, 200);
  const second = await sameClub.json();
  assert.deepEqual(second.support.ESP, { today: club, total: 1, streak: 1, favorite: club, weeklyCounted: false });
  assert.deepEqual(await state(bob), second, "the weekly exclusion survives a reload");
  const retry = await post(bob, first);
  assert.equal(retry.status, 409);
  assert.deepEqual(await retry.json(), { ...second, error: "point_already_given" });
  const today = await state(alice);
  assert.ok(!("recent" in today), "private polling does not carry the public replay data");
  assert.deepEqual((await fanCardState()).recent, [
    { id: club, at: now, previous: now - 1 },
    { id: club, at: now - 1, previous: 0, weeklyPrevious: 0 },
  ], "only accepted claims appear, with no weekly credit for the second browser");
  assert.deepEqual(today.season.points, { [club]: 2 });
  assert.deepEqual(today.season.last, { [club]: now });
  assert.deepEqual(today.season.weeks, { [monday(first.day)]: { points: { [club]: 1 }, last: { [club]: now - 1 } } });
  assert.equal(today.season.startDay, first.day);
  assert.equal(today.season.weeklyStart, monday(first.day));
  assert.equal(today.lastCountry, "ESP");
  assert.deepEqual(today.support, { ESP: { today: club, total: 1, streak: 1, favorite: club } });
  // All remaining countries accept one point, including multiple simultaneous requests.
  const otherCountries = COUNTRIES.filter(c => c !== "ESP");
  const otherPoints = await Promise.all(otherCountries.map(c =>
    post(alice, { ...first, clubId: INITIAL_SEASON.divisions[c][0][0] })));
  assert.ok(otherPoints.every(r => r.status === 200));
  const all = await state(alice);
  assert.equal(Object.keys(all.support).length, COUNTRIES.length);
  for (const country of otherCountries) {
    const id = INITIAL_SEASON.divisions[country][0][0]!;
    assert.equal(all.support[country]?.today, id);
    assert.equal(all.season.points[id], 1);
  }
  assert.equal((await post(alice, { ...first, clubId: INITIAL_SEASON.divisions.ENG[1][0] })).status, 409);
  assert.equal(all.season.roundPoints, undefined);

  now++;
  const tomorrow = await state(alice);
  assert.equal(monday(first.day + 1), first.day + 1, "first day was Sunday");
  assert.deepEqual(weekTable(tomorrow, first.day + 1).points, {});
  const launch = weekTable(tomorrow, first.day - 6);
  assert.deepEqual(launch.priorPoints, []);
  assert.equal(weekWinner(launch, "ESP", 1), club);
  assert.equal(tomorrow.season.points[club], 3);
  assert.equal(tomorrow.season.bonusPoints?.[club], 1, "a one-point weekly winner can only earn one bonus point");
  assert.equal(tomorrow.season.last[club], now);
  assert.equal(tomorrow.support.ESP?.total, 1);
  const bobTomorrow = await state(bob);
  assert.deepEqual(bobTomorrow.season, tomorrow.season, "a second reader cannot duplicate the prize");
  assert.deepEqual(bobTomorrow.support.ESP, { today: null, total: 1, streak: 1, favorite: club });
  assert.equal(tomorrow.support.ESP?.today, null);
  assert.equal(tomorrow.support.ESP?.favorite, club);
  assert.equal(tomorrow.support.ESP?.streak, 1);
  assert.equal(tomorrow.support.ENG?.today, null);
  const stale = await post(alice, first);
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), { ...tomorrow, error: "stale" });
  const next = await (await post(alice, { ...first, day: first.day + 1, clubId: rival })).json();
  assert.deepEqual(next.season.weeks[first.day + 1], { points: { [rival]: 1 }, last: { [rival]: now } });
  assert.deepEqual(next.support.ESP, { today: rival, streak: 2, total: 2, favorite: rival });
  assert.deepEqual(next.support.ENG, { today: null, streak: 1, total: 1, favorite: english });
  assert.equal(next.lastCountry, "ESP");
  now += 2 * dayMs;
  assert.equal((await state(alice)).support.ESP?.streak, 0);
  assert.equal((await (await post(alice, { ...first, day: first.day + 3 })).json()).support.ESP.streak, 1);
  assert.deepEqual((await fanCardState()).recent?.[0], {
    id: club, at: now, previous: (first.day + 1) * dayMs - 1, weeklyPrevious: 0,
  }, "the previous timestamp is the last supporter point, before Monday's award");

  now = (first.day + SEASON_DAYS) * dayMs - 1;
  const lastDay = first.day + SEASON_DAYS - 1;
  assert.equal((await post(bob, { ...first, day: lastDay })).status, 200);
  const final = await state(alice);
  assert.equal(final.season.number, 1);
  assert.deepEqual(Object.keys(final.season.weeks!), [String(monday(lastDay))], "old weeks aren't sent on each poll");
  now++;
  const end = { ...first, day: first.day + SEASON_DAYS };
  const old = await post(alice, end);
  assert.equal(old.status, 409);
  const rolled = await state(alice);
  assert.deepEqual(await old.json(), { ...rolled, error: "stale" });
  assert.equal(rolled.season.weeklyStart, monday(first.day));
  assert.deepEqual(rolled.season, advance(final.season));
  assert.deepEqual(rolled.history, [final.season]);
  assert.ok(rolled.season.divisions.ESP[0].includes(club));
  assert.equal(rolled.support.ESP?.total, 3);
  assert.equal(rolled.support.ESP?.today, null);
  const lastPoint = { id: club, at: now - 1, previous: (first.day + 3) * dayMs, weeklyPrevious: 0 };
  assert.deepEqual((await fanCardState()).recent, [lastPoint], "yesterday's points survive rollover");
  const newSeason = await (await post(alice, { ...end, season: 2 })).json();
  const live = await fanCardState();
  assert.deepEqual(live.recent, [
    { id: club, at: now, previous: 0, weeklyPrevious: 0 }, lastPoint,
  ], "split weeks start a new season's counters at zero");
  assert.equal(homeFanMoments(live)[0]?.kind, "streak");
  assert.equal(homeFanMoments(live)[0]?.value, 2);
  assert.deepEqual(newSeason.season.points, { [club]: 1 });
  assert.deepEqual(newSeason.history, [final.season]);
  const crossing = weekTable(newSeason, monday(end.day));
  assert.equal(crossing.points[club], 2);
  assert.equal(crossing.last[club], now);
  assert.equal(weekWinner(crossing, "ESP", 1), club, "promoted clubs finish the week in their original division");
  const publicScores = await fanCardState(monday(first.day));
  assert.deepEqual(Object.keys(publicScores).sort(), ["history", "now", "season"]);
  assert.equal(weekTable(publicScores, monday(first.day)).points[club], 1, "cards keep the eligible weekly total");
  assert.equal(newSeason.support.ESP.total, 4);
  assert.deepEqual(newSeason.season.roundPoints, { [club]: [1, 0, 0, 0, 0] });
  for (const offset of [11, 12, 14, 15, 59]) {
    now = (end.day + offset) * dayMs;
    for (const clubId of [club, brazilian]) {
      assert.equal((await post(alice, { clubId, season: 2, day: end.day + offset })).status, 200);
    }
    if (offset === 11) {
      const shared = await post(bob, { clubId: brazilian, season: 2, day: end.day + offset });
      assert.equal(shared.status, 200);
      const result: FanState = await shared.json();
      assert.equal(result.support.BRA?.weeklyCounted, false);
      assert.equal(result.season.points[brazilian], 2);
      assert.equal(result.season.roundPoints?.[brazilian]?.[0], 2);
      assert.equal(weekTable(result, monday(end.day + offset)).points[brazilian], 1);
    }
  }
  const finals = await state(alice);
  assert.deepEqual(finals.season.roundPoints, { [club]: [2, 3, 0, 0, 1], [brazilian]: [4, 1, 0, 1] });
  assert.deepEqual(finals.season.points, { [club]: 12, [brazilian]: 10 });
  assert.deepEqual(finals.season.bonusPoints, { [club]: 6, [brazilian]: 4 });
  assert.equal(finals.season.last[club], now, "later points still set the tie-break time");
  now += dayMs;
  const third = await state(alice);
  assert.equal(third.season.number, 3);
  assert.deepEqual(third.history[0], {
    ...finals.season,
    points: { [club]: 13, [brazilian]: 11 },
    bonusPoints: { [club]: 7, [brazilian]: 5 },
    last: { [club]: now, [brazilian]: now },
  });
  assert.deepEqual(third.season.points, {});
  assert.deepEqual(third.season.roundPoints ?? {}, {});
  now += 10 * SEASON_DAYS * dayMs;
  const skipped = await state(alice);
  assert.equal(skipped.season.number, 13);
  assert.deepEqual(skipped.history.map(s => s.number), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
  assert.deepEqual(skipped.support, {});
});

test("the sixth browser cannot join a full IP, even through a different league, until midnight UTC", async t => {
  const { season } = await state("");
  const day = (season.startDay ?? first.day) + 1;
  let now = (day + 1) * dayMs - 1500;
  t.mock.method(Date, "now", () => now);
  const claim = { clubId: club, season: season.number, day };
  const browsers = await Promise.all(Array.from({ length: 7 }, async () => cookieOf(await get())));
  const initial = await state("");
  const before = initial.season.points;
  assert.equal((await post(browsers[0]!, { ...claim, day: day - 1 })).status, 409);
  assert.equal((await post(browsers[0]!, claim)).status, 200);
  assert.equal((await post(browsers[0]!, { ...claim, clubId: rival })).status, 409);

  const results = await Promise.all(browsers.slice(1).map((cookie, i) =>
    post(cookie, { ...claim, clubId: i % 2 ? club : rival })));
  assert.equal(results.filter(r => r.status === 200).length, 4);
  assert.equal(results.filter(r => r.status === 429).length, 2);
  const blocked = results.findIndex(r => r.status === 429);
  const response = results[blocked]!;
  assert.equal(response.headers.get("retry-after"), "2");
  assert.match(response.headers.get("cache-control")!, /private, no-store/);
  const body: FanState = await response.json();
  assert.equal(body.error, "network_limit");
  assert.equal(body.networkFull, true);
  assert.deepEqual(body.networkLimited, COUNTRIES);
  assert.deepEqual(body.support, {});
  assert.equal(body.lastCountry, null);
  const points = (id: number) => (body.season.points[id] ?? 0) - (before[id] ?? 0);
  assert.equal(points(club) + points(rival), 5);
  const weekly = (s: FanState, id: number) => weekTable(s, monday(day)).points[id] ?? 0;
  for (const id of [club, rival]) {
    assert.equal(weekly(body, id) - weekly(initial, id), 1, "five browsers share one weekly point per club");
  }
  assert.equal((await state("")).networkFull, true);
  assert.equal((await (await post(browsers[0]!, claim)).json()).error, "point_already_given");
  const guest = browsers[blocked + 1]!;
  assert.equal((await post(guest, claim, { "x-forwarded-for": "192.0.2.100", "x-vercel-forwarded-for": "192.0.2.100" })).status, 429);
  assert.equal((await post(guest, { ...claim, clubId: english })).status, 429);
  assert.deepEqual((await state(guest)).season.points[club], body.season.points[club]);
  const another = await fanState(undefined, undefined, "192.0.2.100");
  assert.equal(another.state.networkFull, false);
  const otherIP = (await fanState(another.identity, claim, "192.0.2.100")).state;
  assert.equal(otherIP.support.ESP?.today, club);
  assert.equal(weekly(otherIP, club), weekly(body, club) + 1, "another network earns its own weekly point");
  now += 1500;
  assert.equal((await state(guest)).networkFull, false);
  assert.equal((await post(guest, { ...claim, day: day + 1 })).status, 200);
  const nextDay = await state(guest);
  assert.equal(nextDay.support.ESP?.total, 1);
  const week = monday(day + 1);
  assert.equal(weekTable(nextDay, week).points[club], (weekTable(otherIP, week).points[club] ?? 0) + 1,
    "weekly eligibility resets at midnight UTC");
});

test("five different first countries share one roster and every admitted browser gets all 12 points", async t => {
  const { season } = await state("");
  const day = (season.startDay ?? first.day) + 3;
  let now = day * dayMs;
  t.mock.method(Date, "now", () => now);
  const claim = (country: typeof COUNTRIES[number]) => ({
    clubId: INITIAL_SEASON.divisions[country][0][0]!, season: season.number, day,
  });
  // Issuing cookies and a stale submission must not reserve spots.
  const visitors = await Promise.all(Array.from({ length: 6 }, async () => cookieOf(await get())));
  const sixth = visitors[5]!;
  assert.equal((await post(sixth, { ...claim("ENG"), day: day - 1 })).status, 409);
  const five = visitors.slice(0, 5);
  const opening = ["ENG", "ESP", "BRA", "GER", "URU"] as const;
  for (const [i, browser] of five.entries()) {
    const result = await post(browser, claim(opening[i]!));
    assert.equal(result.status, 200);
    assert.equal((await result.json()).networkFull, false);
  }
  const blocked = await state(sixth);
  assert.equal(blocked.networkFull, true);
  for (const country of COUNTRIES) {
    const response = await post(sixth, claim(country));
    assert.equal(response.status, 429);
    assert.equal((await response.json()).error, "network_limit");
  }
  assert.deepEqual((await state(sixth)).season, blocked.season);
  for (const [i, browser] of five.entries()) {
    now += 60001; // Stay clear of the separate per-minute attempt limit.
    assert.equal((await state(browser)).networkFull, false);
    for (const country of COUNTRIES) {
      const response = await post(browser, claim(country));
      assert.equal(response.status, country === opening[i] ? 409 : 200);
    }
    const snapshot = await state(browser);
    assert.equal(snapshot.networkFull, false);
    for (const country of COUNTRIES) assert.equal(snapshot.support[country]?.today, claim(country).clubId);
  }
  assert.equal((await state("")).networkFull, true);
});

test("local history retains a busy six-hour streak across midnight and drops expired points", async t => {
  const { season } = await state("");
  const day = (season.startDay ?? first.day) + 8;
  const hour = dayMs / 24;
  const start = (day + 1) * dayMs - 2 * hour;
  let now = start;
  t.mock.method(Date, "now", () => now);
  for (let i = 0; i < 75; i++) {
    const ip = "192.0.2." + (i + 1);
    const browser = (await fanState(undefined, undefined, ip)).identity;
    const saved = await fanState(browser, { clubId: club, season: season.number, day }, ip);
    assert.equal(saved.state.error, undefined);
  }
  now += 5 * hour;
  const card = await fanCardState();
  assert.equal(card.recent?.length, 75);
  const top = homeFanMoments(card)[0]!;
  assert.equal(top.kind, "streak");
  assert.equal(top.hours, 6);
  assert.equal(top.value, 75);
  now = start + dayMs;
  const expired = await fanCardState();
  assert.equal(expired.recent, undefined);
  assert.equal(expired.season.points[club], card.season.points[club]);
});

test("rejects cross-site, unsigned, malformed, oversized and unknown-club claims", async () => {
  const browser = cookieOf(await get());
  const forged = browser.slice(0, -1) + (browser.endsWith("a") ? "b" : "a");
  assert.equal((await post("", first)).status, 403);
  assert.equal((await post(forged, first)).status, 403);
  assert.notEqual(cookieOf(await get(forged)), forged);
  assert.equal((await post(browser, first, { origin: "https://other.test" })).status, 403);
  assert.equal((await post(browser, first, { "content-type": "text/plain" })).status, 415);
  assert.equal((await post(browser, { ...first, extra: "x".repeat(512) })).status, 413);
  for (const invalid of [null, {}, { ...first, clubId: -1 }, { ...first, clubId: String(club) },
    { ...first, season: 0 }, { ...first, day: 0.5 }, { ...first, day: undefined }]) {
    assert.equal((await post(browser, invalid)).status, 400);
  }
});

test("repeated submissions are limited, reading remains available", async () => {
  const browser = cookieOf(await get());
  for (let i = 0; i < 30; i++) assert.equal((await post(browser, { ...first, day: -1 })).status, 409);
  assert.equal((await post(browser, first)).status, 429);
  assert.equal((await get(browser)).status, 200);
});

const remote = {
  VERCEL: "1",
  VERCEL_ENV: "production",
  UPSTASH_REDIS_REST_URL: "https://example.invalid",
  UPSTASH_REDIS_REST_TOKEN: "test",
};

// Redis EVAL sends the key count before KEYS, followed by ARGV.
const redisArgs = (command: string[]) => command.slice(3 + Number(command[2]));

test("an hourly home read covers the rolling day, even with more than 64 points and tied timestamps", async t => {
  Object.assign(process.env, remote);
  const hour = dayMs / 24;
  const day = monday(first.day) + 4;
  const snapshot = day * dayMs + 5 * hour + 123;
  let now = snapshot;
  t.mock.method(Date, "now", () => now);
  // The oldest point is exactly outside the window. All the others are
  // needed for the 24h total, including the partial hour yesterday.
  const times = [snapshot - dayMs, snapshot - dayMs + 1, ...Array<number>(128).fill(snapshot - 7 * hour), snapshot];
  const records = times.map((at, i) => [
    `point:1:${i + 1}`, `1:${i + 1}:${club}:${at}:${times[i - 1] ?? 0}:${times[i - 1] ?? 0}`,
  ]).reverse().flat();
  const commands: string[][] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    commands.push(JSON.parse(String(init.body)));
    return Response.json({ result: ["",
      ["number", "1", "start", String(day - 1), "revision", String(times.length), "divisions", JSON.stringify(INITIAL_SEASON.divisions),
        "week:0:" + club, `1:${times.length}:${snapshot}`, ...records],
      [String(club), `1:${times.length}:${snapshot}`], [], [], 0,
    ] });
  });
  const card = await fanCardState();
  assert.equal(commands.length, 1);
  const buckets = commands[0]!.slice(10, 3 + Number(commands[0]![2]));
  assert.equal(buckets.length, 25);
  assert.ok(buckets.every((key, i) => key.endsWith(":points:" + (Math.floor(now / hour) - i))));
  assert.deepEqual(card.recent?.map(p => p.at), times.slice(1).reverse());
  assert.deepEqual(homeFanMoments(card)[0], { id: club, country: "ESP", tier: 1, kind: "streak", hours: 24, value: 130 });
  now++;
  assert.equal((await fanCardState()).recent?.length, 129);
  now = snapshot + dayMs;
  assert.equal((await fanCardState()).recent, undefined);
  await fanCardState(undefined, false);
  assert.equal(commands.at(-1)![2], 7, "a share card does not request the log");
});

test("old Redis reserve votes leave other clubs' weekly scores and recent points intact", async t => {
  Object.assign(process.env, remote);
  const now = first.day * dayMs + 100;
  t.mock.method(Date, "now", () => now);
  const divisions = structuredClone(INITIAL_SEASON.divisions);
  divisions.ESP[1].unshift(20983);
  t.mock.method(globalThis, "fetch", async () => Response.json({ result: ["",
    ["number", "1", "start", String(first.day), "revision", "2", "divisions", JSON.stringify(divisions),
      "week:0:" + club, `1:1:${now - 1}`, "week:0:20983", `1:1:${now}`,
      "point:1:1", `1:1:${club}:${now - 1}:0:0`, "point:1:2", `1:2:20983:${now}:0:0`],
    [String(club), `1:1:${now - 1}`, "20983", `1:1:${now}`], [], [], 0,
  ] }));
  const { season, recent } = await fanCardState();
  assert.deepEqual(season.divisions, INITIAL_SEASON.divisions);
  assert.deepEqual(season.points, { [club]: 1 });
  assert.deepEqual(season.weeks?.[monday(first.day)]?.points, { [club]: 1 });
  assert.deepEqual(recent, [{ id: club, at: now - 1, previous: 0, weeklyPrevious: 0 }]);
});

test("a public snapshot replays only verified, consecutive Redis revisions in the current season", async t => {
  Object.assign(process.env, remote);
  const now = first.day * dayMs + 100;
  t.mock.method(Date, "now", () => now);
  const slots: Record<string, string> = {
    "point:1": `1:1:${club}:${now - 2}:0:0`,
    "point:2": `1:2:${club}:${now - 1}:${now - 2}:${now - 2}`,
    "point:3": `1:3:${club}:${now}:${now - 1}`,
  };
  const net = t.mock.method(globalThis, "fetch", async () => Response.json({ result: ["",
    ["number", "1", "start", String(first.day), "revision", "3", "divisions", JSON.stringify(INITIAL_SEASON.divisions),
      "week:0:" + club, `1:2:${now - 1}`, ...Object.entries(slots).flat()],
    [String(club), `1:3:${now}`], [], [], 0,
  ] }));
  const latest = { id: club, at: now, previous: now - 1 };
  assert.deepEqual((await fanCardState()).recent, [
    latest, { id: club, at: now - 1, previous: now - 2, weeklyPrevious: now - 2 },
    { id: club, at: now - 2, previous: 0, weeklyPrevious: 0 },
  ]);
  assert.equal(net.mock.callCount(), 1);
  assert.equal((await fanCardState(monday(first.day))).recent, undefined);
  slots["point:1:3"] = slots["point:3"]!;
  delete slots["point:3"];
  assert.equal((await fanCardState()).recent?.length, 3, "an hourly record joins the previous rotating records");
  delete slots["point:1:3"];
  slots["point:3"] = `1:3:${club}:${now}:${now - 1}`;
  delete slots["point:2"];
  assert.deepEqual((await fanCardState()).recent, [latest], "do not skip a missing revision");
  for (const invalid of [`2:3:${club}:${now}:${now - 1}`, `1:67:${club}:${now}:${now - 1}`,
    `1:3:${club}:${now - 1}:${now - 2}`, `1:3:${club}:${now}:0`, "bad"]) {
    slots["point:3"] = invalid;
    assert.equal((await fanCardState()).recent, undefined, invalid);
  }
  delete slots["point:3"];
  assert.equal((await fanCardState()).recent, undefined, "pre-rollout data has no event times");
});

test("no deployment writes to local storage on missing credentials, unknown environments or Redis failures", async t => {
  Object.assign(process.env, { VERCEL: "1", VERCEL_ENV: "production" });
  assert.equal((await get()).status, 503);
  const net = t.mock.method(globalThis, "fetch", async () => Response.json({ error: "failed" }, { status: 500 }));
  Object.assign(process.env, remote, { VERCEL_ENV: "other" });
  assert.equal((await get()).status, 503);
  assert.equal(net.mock.callCount(), 0);
  Object.assign(process.env, remote);
  assert.equal((await get()).status, 503);
  assert.equal(net.mock.callCount(), 1);
});

test("Redis identities and keys are isolated across deployments, never sending raw cookie or IP", async t => {
  Object.assign(process.env, remote);
  const ip = "192.0.2.1";
  const now = first.day * dayMs;
  t.mock.method(Date, "now", () => now);
  const commands: string[][] = [];
  const net = t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    assert.equal(init.cache, "no-store");
    commands.push(JSON.parse(String(init.body)));
    if (commands.length !== 2) return Response.json({ result: ["", [], [], [], [], 0] });
    return Response.json({ result: ["",
      ["number", "1", "start", String(first.day), "revision", "1", "divisions", JSON.stringify(INITIAL_SEASON.divisions),
        "week:0:" + club, `1:1:${now}`],
      [String(club), `1:1:${now}`], [],
      ["day", String(first.day), "club", String(club), "streak", "1", "total", "1"], 0,
    ] });
  });
  const browser = cookieOf(await get());
  const saved = await post(browser, first, { "x-vercel-forwarded-for": ip });
  assert.equal(saved.status, 200);
  const body = await saved.json();
  assert.deepEqual(body.support, { ESP: { today: club, streak: 1, total: 1, favorite: club } });
  assert.equal(body.lastCountry, "ESP");
  assert.equal(body.networkFull, false);
  assert.deepEqual(body.networkLimited, []);
  const args = redisArgs(commands[1]!);
  assert.equal(args[8], "ESP");
  assert.equal(args[9], 12);
  assert.ok(args[10]!.includes(`,${club},`));
  assert.deepEqual(body.season.points, { [club]: 1 });
  assert.deepEqual(body.season.last, { [club]: now });
  assert.deepEqual(body.season.weeks, { [monday(first.day)]: { points: { [club]: 1 }, last: { [club]: now } } });
  assert.equal(args[12], monday(first.day));
  process.env.VERCEL_ENV = "preview";
  assert.equal((await post(browser, first)).status, 403);
  const preview = cookieOf(await get(browser));
  assert.notEqual(preview, browser);
  assert.equal(net.mock.callCount(), 3);
  for (const [i, command] of commands.entries()) {
    assert.equal(command[0], "EVAL");
    assert.equal(command[2], i === 1 ? 8 : 7);
    if (i === 1) assert.equal(command[10], "footsimu:prod:{polls}:fan-leagues:points:" + Math.floor(now / 3600000));
    const prefix = i === 2 ? "footsimu:uat:" : "footsimu:prod:";
    assert.ok(command.slice(3, 10).every(key => key.startsWith(prefix + "{polls}:fan-leagues:")));
    assert.equal(command[9], command[8]!.replace(":supporters:", ":weekly-clubs:"));
    assert.ok(!JSON.stringify(command).includes(ip));
    assert.ok(!JSON.stringify(command).includes(browser.split("=")[1]!));
  }
  assert.equal(commands[0]![6], commands[1]![6]);
  assert.notEqual(commands[1]![6], commands[2]![6]);
});

test("only Vercel's address sets the daily Redis keys, which rotate at midnight", async t => {
  Object.assign(process.env, remote);
  let now = (first.day + 1) * dayMs - 1;
  t.mock.method(Date, "now", () => now);
  const keys: string[] = [];
  const weeklyKeys: string[] = [];
  const supporters: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const command = JSON.parse(String(init.body));
    keys.push(command[8]);
    weeklyKeys.push(command[9]);
    const args = redisArgs(command);
    supporters.push(args[11]!);
    const error = args[3] ? "network_limit" : "";
    return Response.json({ result: [error, [], [], [], [], 1] });
  });
  const ip = { "x-vercel-forwarded-for": "192.0.2.5" };
  const read = await get("", ip);
  const browser = cookieOf(read);
  assert.equal((await read.json()).networkFull, true);
  const refused = await post(browser, first, { ...ip, "x-forwarded-for": "192.0.2.9" });
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get("retry-after"), "1");
  assert.equal((await refused.json()).error, "network_limit");
  assert.equal((await post(browser, first, { "x-forwarded-for": "192.0.2.9" })).status, 503);
  assert.equal((await post(browser, first, { "x-vercel-forwarded-for": "invalid" })).status, 503);
  for (const value of ["::ffff:192.0.2.5", "192.0.2.6", "2001:db8::1", "2001:0db8:0::1", "2001:db8::2"]) {
    await get("", { "x-vercel-forwarded-for": value });
  }
  now++;
  await get(browser, ip);
  assert.equal(keys.length, 8);
  assert.match(keys[0]!, /:supporters:[a-f0-9]{64}$/);
  assert.deepEqual(weeklyKeys, keys.map(key => key.replace(":supporters:", ":weekly-clubs:")));
  assert.match(supporters[0]!, /^[a-f0-9]{64}$/);
  assert.equal(supporters[0], supporters[1], "GET and POST use the same identity");
  assert.notEqual(supporters[0], supporters[2], "fresh browser on the same IP");
  assert.notEqual(supporters[0], supporters[7], "same browser on a new UTC day");
  assert.equal(keys[0], keys[1]);
  assert.equal(keys[0], keys[2]);
  assert.notEqual(keys[0], keys[3]);
  assert.equal(keys[4], keys[5]);
  assert.notEqual(keys[4], keys[6]);
  assert.notEqual(keys[0], keys[7]);
});

test("Redis reads preserve points from legacy browsers and combine country profiles and cup scores", async t => {
  Object.assign(process.env, remote);
  const second = advance({ ...INITIAL_SEASON, startDay: first.day });
  const day = second.startDay! + 12;
  const now = day * dayMs;
  t.mock.method(Date, "now", () => now);
  const personal = ["day", String(day), "club", String(club), "streak", "2", "total", "7"];
  t.mock.method(globalThis, "fetch", async () => Response.json({ result: ["",
    ["number", "2", "start", String(second.startDay), "revision", "4",
      "divisions", JSON.stringify(second.divisions), "entries", JSON.stringify(second.entries)],
    [String(club), `2:3:${now}:1:2:0:0:0`, String(brazilian), `2:1:${now}:1:0:0:0`],
    [], personal, 0,
  ] }));
  const response = await get();
  const legacy = await response.json();
  assert.deepEqual(legacy.support, { ESP: { today: club, favorite: club, streak: 2, total: 7 } });
  assert.equal(legacy.lastCountry, "ESP");
  personal.push("lastCountry", "BRA", "BRA:day", String(day), "BRA:club", String(brazilian), "BRA:streak", "1", "BRA:total", "1");
  const merged = await state(cookieOf(response));
  assert.deepEqual(merged.support, { ...legacy.support, BRA: { today: brazilian, favorite: brazilian, streak: 1, total: 1 } });
  assert.equal(merged.lastCountry, "BRA");
  assert.deepEqual(merged.season.entries, second.entries);
  assert.deepEqual(merged.season.roundPoints, { [club]: [1, 2, 0, 0, 0], [brazilian]: [1, 0, 0, 0] });
  assert.equal(merged.season.weeks, undefined, "legacy league points are not counted as weekly points");
  personal.push("ESP:day", String(day), "ESP:club", String(rival), "ESP:streak", "3", "ESP:total", "8");
  assert.deepEqual((await state(cookieOf(response))).support.ESP, { today: rival, favorite: rival, streak: 3, total: 8 });
});

test("Redis confirms a shared weekly point without losing the season point or another country's status", async t => {
  Object.assign(process.env, remote);
  const now = first.day * dayMs + 100;
  t.mock.method(Date, "now", () => now);
  let saved = false;
  t.mock.method(globalThis, "fetch", async () => Response.json({ result: ["",
    ["number", "1", "start", String(first.day), "revision", saved ? "3" : "2",
      "divisions", JSON.stringify(INITIAL_SEASON.divisions), "week:0:" + club, `1:1:${now - 1}`,
      "week:0:" + english, `1:1:${now - 2}`],
    [String(club), saved ? `1:2:${now}` : `1:1:${now - 1}`, String(english), `1:1:${now - 2}`], [],
    ["lastCountry", saved ? "ESP" : "ENG", "ENG:day", String(first.day), "ENG:club", String(english),
      "ENG:streak", "1", "ENG:total", "1", "ENG:weeklyCounted", "1",
      ...(saved ? ["ESP:day", String(first.day), "ESP:club", String(club), "ESP:streak", "1", "ESP:total", "1",
        "ESP:weeklyCounted", "0"] : [])], 0,
  ] }));
  const ip = { "x-vercel-forwarded-for": "192.0.2.5" };
  const browser = cookieOf(await get("", ip));
  saved = true;
  const response = await post(browser, first, ip);
  assert.equal(response.status, 200);
  const result: FanState = await response.json();
  assert.deepEqual(result.support, {
    ESP: { today: club, favorite: club, streak: 1, total: 1, weeklyCounted: false },
    ENG: { today: english, favorite: english, streak: 1, total: 1 },
  });
  assert.equal(result.season.points[club], 2);
  assert.equal(weekTable(result, monday(first.day)).points[club], 1);
  assert.deepEqual(await (await get(browser, ip)).json(), result);
});

test("Monday awards use the previous season's four-week medians, including zeros, even after the weeks leave the UI", async t => {
  Object.assign(process.env, remote);
  const start = monday(first.day);
  const ids = INITIAL_SEASON.divisions.ENG[0].slice(0, 7);
  const scores = (values: number[]) => Object.fromEntries(ids.map((id, i) => [id, values[i]!] as const).filter(([, n]) => n));
  const history = [
    [4, 60, 9, 10, 10, 12, 14],
    [4, 7, 9, 10, 10, 12, 14],
    [16, 5, 9, 10, 10, 12, 14],
    [20, 0, 9, 10, 10, 12, 14],
    [1, 100, 9, 10, 10, 12, 14],
    [1, 100, 9, 10, 10, 12, 14],
  ];
  const weeks = Object.fromEntries(history.map((values, i) => {
    const day = start - (i + 1) * 7;
    const points = scores(values);
    return [day, {
      points,
      last: Object.fromEntries(Object.keys(points).map(id => [id, day * dayMs])),
    }];
  }));
  const previous = { ...INITIAL_SEASON, startDay: start - SEASON_DAYS,
    points: scores(ids.map((_, i) => history.reduce((n, values) => n + values[i]!, 0))), last: weeks[start - 7]!.last };
  const season = advance(previous);
  const points = scores([14, 12, 11, 10, 9, 8, 7]);
  const close = (start + 7) * dayMs;
  let now = close - 1;
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async () => Response.json({ result: ["",
    ["number", "2", "start", String(start), "revision", "71", "divisions", JSON.stringify(season.divisions),
      "entries", JSON.stringify(season.entries), ...ids.flatMap(id => ["week:0:" + id, `2:${points[id]}:${close - 1}`])],
    ids.flatMap(id => [String(id), `2:${points[id]}:${close - 1}:${points[id]}:0:0:0:0`]),
    [[JSON.stringify(previous), JSON.stringify(weeks)]], [], 0,
  ] }));
  const live = await state("");
  assert.deepEqual(live.season.points, points);
  assert.equal(live.season.bonusPoints, undefined);
  assert.equal(Object.keys(live.history[0]!.weeks!).length, 5, "only five earlier weeks are sent alongside the live week");
  assert.equal(live.history[0]?.weeks?.[start - 42], undefined);
  assert.equal(weekWinner(weekTable(live, start), "ENG", 0), ids[1]);
  now++;
  const closed = await state("");
  const week = weekTable(closed, start);
  assert.deepEqual(week.points, points);
  assert.equal(Object.keys(closed.history[0]!.weeks!).length, 4);
  const leaders = weeklyRanking(week, "ENG", 0).slice(0, 2);
  assert.deepEqual(leaders.map(row => [row.id, row.target, row.performance]), [[ids[1], 6, 200], [ids[0], 10, 140]]);
  assert.equal(weekWinner(week, "ENG", 0), ids[1], "12 / 6 beats 14 / 10 despite last week's outlier");
  const bonus = { [ids[1]!]: 12, [ids[0]!]: 7, [ids[2]!]: 5, [ids[3]!]: 3, [ids[4]!]: 2 };
  assert.deepEqual(closed.season.bonusPoints, bonus);
  assert.deepEqual(closed.season.points, scores([21, 24, 16, 13, 11, 8, 7]));
  assert.deepEqual(closed.season.roundPoints, live.season.roundPoints);
  const card = await fanCardState(start);
  assert.deepEqual(card.season, closed.season);
  assert.equal(weekWinner(weekTable(card, start), "ENG", 0), ids[1]);
  now += 28 * dayMs;
  const later = await state("");
  assert.equal(later.history[0]?.weeks, undefined);
  assert.deepEqual(later.season.bonusPoints, bonus);
});

test("public Redis cards can attest past weeks without a browser, while ordinary snapshots omit them", async t => {
  Object.assign(process.env, remote);
  const start = first.day;
  const oldWeek = monday(start);
  const weeks = { [oldWeek]: { points: { [club]: 3 }, last: { [club]: start * dayMs } } };
  const archived = { ...INITIAL_SEASON, startDay: start, ...weeks[oldWeek] };
  const current = advance(archived);
  const day = current.startDay! + 15;
  const now = day * dayMs;
  t.mock.method(Date, "now", () => now);
  const slot = (monday(day) - monday(current.startDay!)) / 7;
  const commands: string[][] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const command = JSON.parse(String(init.body));
    commands.push(command);
    return Response.json({ result: ["",
      ["number", "2", "start", String(current.startDay), "revision", "1", "divisions", JSON.stringify(current.divisions),
        "entries", JSON.stringify(current.entries), `week:${slot}:${club}`, `2:1:${now}`],
      [String(club), `2:1:${now}:0:1:0:0:0`],
      [[JSON.stringify(archived), JSON.stringify(weeks)]], [], 0,
    ] });
  });
  const game = await state("");
  const card = await fanCardState(oldWeek);
  assert.deepEqual(game.season, card.season);
  assert.equal(game.history[0]?.weeks, undefined);
  assert.equal(weekTable(card, oldWeek).points[club], 3);
  assert.equal(weekTable(card, monday(day)).points[club], 1);
  assert.deepEqual(Object.keys(card).sort(), ["history", "now", "season"]);
  const args = redisArgs(commands[1]!);
  assert.equal(args[3], "", "no claim");
  assert.equal(args[11], "", "no browser");
  assert.equal(args[12], oldWeek, "read the archived week requested for the card");
});

test("a card requires all four target weeks at the archive boundary", async t => {
  Object.assign(process.env, remote);
  const start = monday(first.day);
  const old = { ...INITIAL_SEASON, number: 2, startDay: start };
  const scores = (day: number) => ({ points: { [club]: 3 }, last: { [club]: day * dayMs } });
  const weeks = Object.fromEntries([0, 7, 14, 21, 28].map(offset => [start + offset, scores(start + offset)]));
  const history = Array.from({ length: 10 }, (_, i) => [
    JSON.stringify({ ...old, number: 11 - i, startDay: start + (9 - i) * SEASON_DAYS }),
    i === 9 ? JSON.stringify(weeks) : null,
  ]);
  const current = start + 10 * SEASON_DAYS;
  t.mock.method(Date, "now", () => current * dayMs);
  t.mock.method(globalThis, "fetch", async () => Response.json({ result: ["",
    ["number", "12", "start", String(current), "revision", "0", "divisions", JSON.stringify(old.divisions)],
    [], history, [], 0,
  ] }));
  const incomplete = await fanCardState(start + 21);
  assert.deepEqual(weekTable(incomplete, start + 21).points, {});
  const complete = await fanCardState(start + 28);
  const table = weekTable(complete, start + 28);
  assert.deepEqual(table.priorPoints.map(week => week[club]), [3, 3, 3, 3]);
  assert.equal(table.points[club], 3);
});

test("a contested rollover retries against the latest revision without dropping the last point", async t => {
  Object.assign(process.env, remote);
  const start = first.day;
  t.mock.method(Date, "now", () => (start + SEASON_DAYS) * dayMs);
  const divisions = INITIAL_SEASON.divisions;
  const last = (start + SEASON_DAYS) * dayMs - 1;
  const completed = { number: 1, startDay: start, divisions, points: { [club]: 2 }, last: { [club]: last } };
  const weeks = { [monday(start + SEASON_DAYS - 1)]: { points: completed.points, last: completed.last } };
  const slot = (monday(start + SEASON_DAYS - 1) - monday(start)) / 7;
  const next = advance(completed);
  const transitions: string[][] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    transitions.push(redisArgs(JSON.parse(String(init.body))).slice(13));
    const rev = transitions.length;
    if (rev < 3) {
      return Response.json({ result: ["", ["number", "1", "start", String(start), "revision", String(rev),
        "divisions", JSON.stringify(divisions), `week:${slot}:${club}`, `1:${rev}:${last}`],
        [String(club), `1:${rev}:${last}`], [], [], 0] });
    }
    return Response.json({ result: ["", ["number", "2", "start", String(next.startDay), "revision", "0",
      "divisions", JSON.stringify(next.divisions), "entries", JSON.stringify(next.entries), `week:${slot}:${club}`, `1:2:${last}`],
      [String(club), `1:2:${last}`], [[JSON.stringify(completed), JSON.stringify(weeks)]], [], 0] });
  });
  const response = await get();
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.season, next);
  assert.deepEqual(body.history, [{ ...completed, weeks }]);
  assert.deepEqual(transitions[0], []);
  assert.equal(transitions[1]![1], "1");
  assert.deepEqual(transitions[2], [1, "2", 2, next.startDay, JSON.stringify(next.divisions), JSON.stringify(next.entries),
    JSON.stringify(weeks), JSON.stringify(completed)]);
});
