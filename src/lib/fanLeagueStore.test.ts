import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { NextRequest } from "next/server.js";
import { GET, POST } from "../app/api/fan-leagues/route.ts";
import { INITIAL_SEASON } from "../config/fanLeagues.ts";
import { advance, COUNTRIES, SEASON_DAYS } from "./fanLeagues.ts";
import type { FanState } from "./fanLeagueState.ts";

const origin = "https://footsimu.com";
const url = origin + "/api/fan-leagues";
const dayMs = 86400000;
const club = INITIAL_SEASON.divisions.ESP[1][0]!;
const rival = INITIAL_SEASON.divisions.ESP[0][0]!;
const english = INITIAL_SEASON.divisions.ENG[0][0]!;
const brazilian = INITIAL_SEASON.divisions.BRA[0][0]!;
const first = { clubId: club, season: 1, day: 21234 };
const get = (cookie = "") => GET(new NextRequest(url, { headers: { cookie } }));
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

test("one point per country per UTC day across both tiers, with independent streaks and cup rounds", async t => {
  let now = (first.day + 1) * dayMs - 1;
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
    now, season: INITIAL_SEASON, history: [], support: {}, lastCountry: null,
  });

  const [support, duplicate] = await Promise.all([post(alice, first), post(alice, { ...first, clubId: rival })]);
  assert.equal(support.status, 200);
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), { ...await support.json(), error: "point_already_given" });
  assert.deepEqual((await state(bob)).support, {});
  assert.equal((await post(bob, first)).status, 200);
  const today = await state(alice);
  assert.deepEqual(today.season.points, { [club]: 2 });
  assert.deepEqual(today.season.last, { [club]: now });
  assert.equal(today.season.startDay, first.day);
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
  assert.equal(tomorrow.support.ESP?.today, null);
  assert.equal(tomorrow.support.ESP?.favorite, club);
  assert.equal(tomorrow.support.ESP?.streak, 1);
  assert.equal(tomorrow.support.ENG?.today, null);
  const stale = await post(alice, first);
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), { ...tomorrow, error: "stale" });
  const next = await (await post(alice, { ...first, day: first.day + 1, clubId: rival })).json();
  assert.deepEqual(next.support.ESP, { today: rival, streak: 2, total: 2, favorite: rival });
  assert.deepEqual(next.support.ENG, { today: null, streak: 1, total: 1, favorite: english });
  assert.equal(next.lastCountry, "ESP");
  now += 2 * dayMs;
  assert.equal((await state(alice)).support.ESP?.streak, 0);
  assert.equal((await (await post(alice, { ...first, day: first.day + 3 })).json()).support.ESP.streak, 1);

  now = (first.day + SEASON_DAYS) * dayMs - 1;
  const final = await state(alice);
  assert.equal(final.season.number, 1);
  now++;
  const end = { ...first, day: first.day + SEASON_DAYS };
  const old = await post(alice, end);
  assert.equal(old.status, 409);
  const rolled = await state(alice);
  assert.deepEqual(await old.json(), { ...rolled, error: "stale" });
  assert.deepEqual(rolled.season, advance(final.season));
  assert.deepEqual(rolled.history, [final.season]);
  assert.ok(rolled.season.divisions.ESP[0].includes(club));
  assert.equal(rolled.support.ESP?.total, 3);
  assert.equal(rolled.support.ESP?.today, null);
  const newSeason = await (await post(alice, { ...end, season: 2 })).json();
  assert.deepEqual(newSeason.season.points, { [club]: 1 });
  assert.deepEqual(newSeason.history, [final.season]);
  assert.equal(newSeason.support.ESP.total, 4);
  assert.deepEqual(newSeason.season.roundPoints, { [club]: [1, 0, 0, 0, 0] });
  for (const offset of [11, 12, 14, 15, 59]) {
    now = (end.day + offset) * dayMs;
    for (const clubId of [club, brazilian]) {
      assert.equal((await post(alice, { clubId, season: 2, day: end.day + offset })).status, 200);
    }
  }
  const finals = await state(alice);
  assert.deepEqual(finals.season.roundPoints, { [club]: [2, 3, 0, 0, 1], [brazilian]: [3, 1, 0, 1] });
  assert.deepEqual(finals.season.points, { [club]: 6, [brazilian]: 5 });
  now += dayMs;
  const third = await state(alice);
  assert.equal(third.season.number, 3);
  assert.deepEqual(third.history[0], finals.season);
  assert.deepEqual(third.season.roundPoints ?? {}, {});
  now += 10 * SEASON_DAYS * dayMs;
  const skipped = await state(alice);
  assert.equal(skipped.season.number, 13);
  assert.deepEqual(skipped.history.map(s => s.number), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
  assert.deepEqual(skipped.support, {});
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
    if (commands.length !== 2) return Response.json({ result: ["", [], [], [], []] });
    return Response.json({ result: ["",
      ["number", "1", "start", String(first.day), "revision", "1", "divisions", JSON.stringify(INITIAL_SEASON.divisions)],
      [String(club), `1:1:${now}`], [],
      ["day", String(first.day), "club", String(club), "streak", "1", "total", "1"],
    ] });
  });
  const browser = cookieOf(await get());
  const saved = await post(browser, first, { "x-vercel-forwarded-for": ip });
  assert.equal(saved.status, 200);
  const body = await saved.json();
  assert.deepEqual(body.support, { ESP: { today: club, streak: 1, total: 1, favorite: club } });
  assert.equal(body.lastCountry, "ESP");
  assert.equal(commands[1]![16], "ESP");
  assert.equal(commands[1]![17], 12);
  assert.ok(commands[1]![18]!.includes(`,${club},`));
  assert.deepEqual(body.season.points, { [club]: 1 });
  assert.deepEqual(body.season.last, { [club]: now });
  process.env.VERCEL_ENV = "preview";
  assert.equal((await post(browser, first)).status, 403);
  const preview = cookieOf(await get(browser));
  assert.notEqual(preview, browser);
  assert.equal(net.mock.callCount(), 3);
  for (const [i, command] of commands.entries()) {
    assert.equal(command[0], "EVAL");
    assert.equal(command[2], 5);
    const prefix = i === 2 ? "footsimu:uat:" : "footsimu:prod:";
    assert.ok(command.slice(3, 8).every(key => key.startsWith(prefix + "{polls}:fan-leagues:")));
    assert.ok(!JSON.stringify(command).includes(ip));
    assert.ok(!JSON.stringify(command).includes(browser.split("=")[1]!));
  }
  assert.equal(commands[0]![6], commands[1]![6]);
  assert.notEqual(commands[1]![6], commands[2]![6]);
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
    [], personal,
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
  personal.push("ESP:day", String(day), "ESP:club", String(rival), "ESP:streak", "3", "ESP:total", "8");
  assert.deepEqual((await state(cookieOf(response))).support.ESP, { today: rival, favorite: rival, streak: 3, total: 8 });
});

test("a contested rollover retries against the latest revision without dropping the last point", async t => {
  Object.assign(process.env, remote);
  const start = first.day;
  t.mock.method(Date, "now", () => (start + SEASON_DAYS) * dayMs);
  const divisions = INITIAL_SEASON.divisions;
  const last = (start + SEASON_DAYS) * dayMs - 1;
  const completed = { number: 1, startDay: start, divisions, points: { [club]: 2 }, last: { [club]: last } };
  const next = advance(completed);
  const transitions: string[][] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    transitions.push(JSON.parse(String(init.body)).slice(19));
    const rev = transitions.length;
    if (rev < 3) {
      return Response.json({ result: ["", ["number", "1", "start", String(start), "revision", String(rev),
        "divisions", JSON.stringify(divisions)], [String(club), `1:${rev}:${last}`], [], []] });
    }
    return Response.json({ result: ["", ["number", "2", "start", String(next.startDay), "revision", "0",
      "divisions", JSON.stringify(next.divisions), "entries", JSON.stringify(next.entries)], [String(club), `1:2:${last}`], [JSON.stringify(completed)], []] });
  });
  const response = await get();
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.season, next);
  assert.deepEqual(body.history, [completed]);
  assert.deepEqual(transitions[0], []);
  assert.equal(transitions[1]![1], "1");
  assert.deepEqual(transitions[2], [1, "2", 2, next.startDay, JSON.stringify(next.divisions), JSON.stringify(next.entries), JSON.stringify(completed)]);
});
