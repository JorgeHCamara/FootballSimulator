import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { homeBattleWeek } from "./homeBattleWeek.ts";
import { battleScore } from "./pollStore.ts";
import { NextRequest } from "next/server.js";
import { GET, POST } from "../app/api/polls/route.ts";
import { BATTLES, CLUB_BATTLES, PLAYER_BATTLES, battleSides, featuredBattle, weekDeadline } from "../config/battles.ts";
import { UNITED_POLL } from "../config/pollList.ts";
import { POLLS } from "../config/polls.ts";

const origin = "https://footsimu.com";
const url = origin + "/api/polls";
const fans = POLLS.filter(p => p.kind === "fans");
const pollId = fans[0]!.id;
const first = { pollId, clubId: fans[0]!.clubs[0]!.id };
const second = { pollId, clubId: fans[0]!.clubs[1]!.id };
const get = (cookie = "", query = "") => GET(new NextRequest(url + query, { headers: { cookie } }));
const post = (cookie: string, ballot: unknown, headers = {}, query = "") => POST(new NextRequest(url + query, {
  method: "POST",
  headers: { cookie, origin, "content-type": "application/json", ...headers },
  body: JSON.stringify(ballot),
}));
const newBrowser = async () => (await get()).headers.get("set-cookie")!.split(";")[0]!;
const weekly = "?battles=1";
const duel = CLUB_BATTLES[0]!;
const brazil = PLAYER_BATTLES.find(b => b.id === "ronaldinho-vs-ronaldo")!;
const germany = PLAYER_BATTLES.find(b => b.id === "beckenbauer-vs-matthaus")!;
const vote = (cookie: string, ballot: unknown) => post(cookie, ballot, {}, weekly);

beforeEach(() => {
  // This test file runs in its own Node process. Never touch a real deployment.
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  Object.assign(process.env, { NODE_ENV: "development" });
});

test("Home keeps the section links without guessing a week when storage is unavailable", async () => {
  Object.assign(process.env, { NODE_ENV: "production", VERCEL_ENV: "preview" });
  assert.equal(await homeBattleWeek(), null);
  assert.equal(await battleScore(brazil, "en"), undefined);
});

test("retries, changes and independent browsers each count once per poll", async () => {
  const session = await get();
  const header = session.headers.get("set-cookie")!;
  assert.match(header, /HttpOnly/);
  assert.match(header, /Secure/);
  assert.match(header, /Path=\/api\/polls/);
  assert.doesNotMatch(header, /Max-Age/);
  const alice = header.split(";")[0]!;
  const bob = await newBrowser();
  assert.notEqual(alice, bob);
  const submitted = await post(alice, first);
  assert.equal(submitted.status, 200);
  assert.match(submitted.headers.get("set-cookie")!, /Max-Age=31536000/);
  assert.match(submitted.headers.get("cache-control")!, /private, no-store/);
  const results = await submitted.json();
  assert.deepEqual(results[pollId], { total: 1, vote: first.clubId, counts: { [first.clubId]: 1 } });
  assert.deepEqual(await (await post(alice, first)).json(), results);
  assert.deepEqual((await (await get(bob)).json())[pollId], { total: 1 });
  assert.equal((await post(bob, first)).status, 200);
  const changed = await (await post(alice, second)).json();
  assert.deepEqual(changed[pollId], { total: 2, vote: second.clubId, counts: { [first.clubId]: 1, [second.clubId]: 1 } });
  assert.equal((await (await get(bob)).json())[pollId].vote, first.clubId);
  const other = fans[1]!;
  const another = await (await post(bob, { pollId: other.id, clubId: other.clubs[0]!.id })).json();
  assert.equal(another[pollId].total, 2);
  assert.equal(another[other.id].total, 1);
  assert.deepEqual((await (await get(alice)).json())[other.id], { total: 1 });
  const home = await get(alice, "?totals=1");
  assert.equal(home.headers.get("set-cookie"), null);
  assert.match(home.headers.get("cache-control")!, /public/);
  assert.deepEqual((await home.json())[pollId], { total: 2 });
});

test("United accepts only Yes and No, independently of the Premier League fans vote", async () => {
  const alice = await newBrowser();
  const bob = await newBrowser();
  const id = UNITED_POLL.id;
  const yes = { pollId: id, clubId: 1 };
  const no = { pollId: id, clubId: 2 };
  for (const clubId of [0, 3, "1", "no", true, UNITED_POLL.clubId]) {
    assert.equal((await post(alice, { pollId: id, clubId })).status, 400);
  }
  const original = await (await post(alice, first)).json();
  assert.deepEqual(original[id], { total: 0 });
  const saved = await (await post(alice, yes)).json();
  assert.deepEqual(saved[id], { total: 1, vote: 1, counts: { 1: 1 } });
  assert.deepEqual(saved[pollId], original[pollId]);
  assert.deepEqual(await (await post(alice, yes)).json(), saved);
  assert.deepEqual((await (await get(bob)).json())[id], { total: 1 });
  const split = await (await post(bob, no)).json();
  assert.deepEqual(split[id], { total: 2, vote: 2, counts: { 1: 1, 2: 1 } });
  assert.equal((await post(alice, no)).status, 200);
  const restored = await (await get(alice)).json();
  assert.deepEqual(restored[id], { total: 2, vote: 2, counts: { 2: 2 } });
  assert.deepEqual(restored[pollId], original[pollId]);
  assert.deepEqual((await (await get(alice, "?totals=1")).json())[id], { total: 2 });
});

test("Brasileirão 2027 accepts promoted clubs, rejects relegated clubs and moves a vote", async () => {
  const browser = await newBrowser();
  const pollId = "brasileirao-2027-best-fans";
  assert.equal((await post(browser, { pollId, clubId: 1936 })).status, 400);
  const original = await post(browser, { pollId, clubId: 6272 });
  assert.equal((await original.json())[pollId].vote, 6272);
  const changed = await post(browser, { pollId, clubId: 819 });
  assert.deepEqual((await changed.json())[pollId], { total: 1, vote: 819, counts: { 819: 1 } });
});

test("invalid submissions and cross-site writes are rejected before storage", async () => {
  const browser = await newBrowser();
  assert.equal((await post("", first)).status, 403);
  assert.equal((await post("footsimu-polls=invalid", first)).status, 403);
  assert.equal((await post(browser, first, { origin: "https://other.test" })).status, 403);
  assert.equal((await post(browser, first, { origin: "http://footsimu.com" })).status, 403);
  assert.equal((await post(browser, first, { "content-type": "text/plain" })).status, 415);
  assert.equal((await post(browser, first, { "content-length": "1000" })).status, 413);
  assert.equal((await post(browser, { ...first, extra: "x".repeat(512) })).status, 413);
  for (const invalid of [null, {}, { pollId, clubId: String(first.clubId) }, { pollId, clubId: fans[1]!.clubs[0]!.id }, { ...first, pollId: "other" }]) {
    assert.equal((await post(browser, invalid)).status, 400);
  }
  assert.equal((await (await get(browser)).json())[pollId].vote, undefined);
});

test("head-to-head votes are private, changeable and isolated by rivalry and UTC week", async t => {
  let now = weekDeadline(0) - 1;
  t.mock.method(Date, "now", () => now);
  const session = await get("", weekly);
  const alice = session.headers.get("set-cookie")!.split(";")[0]!;
  const { states, week, deadline, serverTime } = await session.json();
  assert.equal(week, 0);
  assert.equal(deadline, now + 7 * 86400000);
  assert.equal(deadline - serverTime, 604800000);
  assert.deepEqual(Object.keys(states), BATTLES.map(b => b.id));
  const bob = await newBrowser();
  const left = { pollId: duel.id, clubId: duel.clubs[0].id, week };
  const right = { ...left, clubId: duel.clubs[1].id };
  const saved = await vote(alice, left);
  assert.equal(saved.status, 200);
  assert.match(saved.headers.get("cache-control")!, /private, no-store/);
  assert.equal((await saved.json()).week, week);
  assert.deepEqual((await (await get(bob, weekly)).json()).states[duel.id], { total: 1 });
  assert.deepEqual(await battleScore(duel, "en"), ["100.0%", "0.0%"]);
  assert.deepEqual(await battleScore(brazil, "pt"), ["0,0%", "0,0%"]);
  assert.equal((await vote(bob, left)).status, 200);
  for (const choice of [right, right]) {
    const { states } = await (await vote(alice, choice)).json();
    assert.deepEqual(states[duel.id], {
      total: 2, vote: right.clubId, counts: { [left.clubId]: 1, [right.clubId]: 1 },
    });
  }
  for (const other of BATTLES.slice(1)) {
    const result = await vote(alice, { pollId: other.id, clubId: battleSides(other)[0].id, week });
    const { states } = await result.json();
    assert.equal(states[other.id].total, 1);
    assert.equal(states[duel.id].vote, right.clubId);
  }
  const totals = await get(alice, weekly + "&totals=1");
  assert.equal(totals.headers.get("set-cookie"), null);
  assert.deepEqual((await totals.json()).states[duel.id], { total: 2 });
  assert.equal((await (await get(alice)).json())[duel.id], undefined);
  // Cross the old Monday boundary. Neither votes nor the new deadline move.
  now++;
  const clock = await get("", weekly + "&clock=1");
  assert.equal(clock.headers.get("set-cookie"), null);
  assert.deepEqual(await clock.json(), { week, deadline, serverTime: now });
  const homeWeek = await homeBattleWeek();
  assert.equal(homeWeek, week);
  assert.equal(featuredBattle(homeWeek!, "players").id, brazil.id);
  assert.equal(featuredBattle(homeWeek!, "clubs").id, duel.id);
  now = deadline - 1;
  const extended = await (await get(alice, weekly)).json();
  assert.equal(extended.deadline, deadline);
  assert.equal(extended.states[duel.id].vote, right.clubId);
  assert.equal(extended.states[brazil.id].vote, brazil.players[0].id);
  assert.equal(extended.states[germany.id].vote, germany.players[0].id);
  now++;
  assert.equal((await vote(alice, left)).status, 409);
  const fresh = await (await get(alice, weekly)).json();
  assert.equal(fresh.week, 1);
  assert.equal(await homeBattleWeek(), fresh.week);
  assert.equal(fresh.deadline, deadline + 7 * 86400000);
  assert.deepEqual(fresh.states[duel.id], { total: 0 });
  assert.equal((await vote(alice, { ...left, week: 1 })).status, 200);
});

test("Brazil and Germany votes survive reload and changes independently of each other and club battles", async t => {
  t.mock.method(Date, "now", () => weekDeadline(3) - 1);
  const [ronaldinho, ronaldo] = brazil.players;
  const browser = await newBrowser();
  const { week } = await (await get(browser, weekly)).json();
  const left = { pollId: brazil.id, clubId: ronaldinho.id, week };
  const right = { ...left, clubId: ronaldo.id };
  const [beckenbauer, matthaus] = germany.players;
  const captain = { pollId: germany.id, clubId: beckenbauer.id, week };
  assert.equal((await vote(browser, { ...left, pollId: germany.id })).status, 400);
  assert.equal((await vote(browser, captain)).status, 200);
  assert.equal((await vote(browser, { ...left, clubId: duel.clubs[0].id })).status, 400);
  assert.equal((await vote(browser, left)).status, 200);
  assert.deepEqual((await (await get("", weekly)).json()).states[brazil.id], { total: 1 });
  for (const pick of [right, right]) assert.equal((await vote(browser, pick)).status, 200);
  const saved = await (await get(browser, weekly)).json();
  assert.deepEqual(saved.states[germany.id], { total: 1, vote: beckenbauer.id, counts: { [beckenbauer.id]: 1 } });
  assert.equal((await vote(browser, { ...captain, clubId: matthaus.id })).status, 200);
  const { states } = await (await get(browser, weekly)).json();
  assert.deepEqual(states[germany.id], { total: 1, vote: matthaus.id, counts: { [matthaus.id]: 1 } });
  assert.deepEqual(states[brazil.id], { total: 1, vote: ronaldo.id, counts: { [ronaldo.id]: 1 } });
  assert.deepEqual(states[duel.id], { total: 0 });
});

test("head-to-head rejects wrong clubs, missing weeks and votes sent to the wrong ballot type", async () => {
  const cookie = await newBrowser();
  const { week } = await (await get(cookie, weekly)).json();
  const pick = { pollId: duel.id, clubId: duel.clubs[0].id };
  assert.equal((await vote(cookie, pick)).status, 400);
  assert.equal((await vote(cookie, { ...pick, week: String(week) })).status, 400);
  assert.equal((await vote(cookie, { ...pick, week, clubId: CLUB_BATTLES[1]!.clubs[0].id })).status, 400);
  assert.equal((await vote(cookie, { ...first, week })).status, 400);
  assert.equal((await post(cookie, pick)).status, 400);
  assert.equal((await vote("", { ...pick, week })).status, 403);
});

test("a burst of repeated submissions is limited", async () => {
  const browser = await newBrowser();
  for (let i = 0; i < 30; i++) assert.equal((await post(browser, first)).status, 200);
  assert.equal((await post(browser, second)).status, 429);
  assert.equal((await (await get(browser)).json())[pollId].vote, first.clubId);
});

test("missing production credentials or a Redis outage never produce local votes", async t => {
  const browser = await newBrowser();
  Object.assign(process.env, { NODE_ENV: "production", VERCEL_ENV: "production" });
  assert.equal((await get()).status, 503);
  assert.equal((await post(browser, first)).status, 503);
  process.env.UPSTASH_REDIS_REST_URL = "https://example.invalid";
  process.env.UPSTASH_REDIS_REST_TOKEN = "test";
  t.mock.method(globalThis, "fetch", async () => Response.json({ error: "failed" }, { status: 500 }));
  assert.equal((await post(browser, first)).status, 503);
  assert.equal((await get("", "?totals=1")).status, 503);
});

test("the Redis request uses one script, opaque voter fields and no raw IP", async t => {
  const browser = await newBrowser();
  Object.assign(process.env, {
    VERCEL: "1",
    VERCEL_ENV: "production",
    UPSTASH_REDIS_REST_URL: "https://example.invalid",
    UPSTASH_REDIS_REST_TOKEN: "test",
  });
  const ip = "192.0.2.1";
  const net = t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const body = String(init.body);
    assert.ok(!body.includes(ip) && !body.includes(browser.split("=")[1]!));
    assert.equal(init.cache, "no-store");
    const [cmd, , keyCount, ...args] = JSON.parse(body);
    assert.equal(cmd, "EVAL");
    assert.equal(keyCount, 1 + 2 * POLLS.length);
    const [target, choice] = args.slice(keyCount, keyCount + 2);
    assert.equal(typeof choice, "number");
    assert.equal(new Set(args.slice(keyCount + 3)).size, POLLS.length);
    return Response.json({ result: POLLS.map((_, index) =>
      index + 1 === target ? [1, String(choice), [String(choice), "1"]] : [0]) });
  });
  for (const ballot of [first, { pollId: UNITED_POLL.id, clubId: 2 }]) {
    const saved = await post(browser, ballot, { "x-vercel-forwarded-for": ip });
    assert.equal(saved.status, 200);
    assert.equal(net.mock.callCount(), 1);
    assert.deepEqual((await saved.json())[ballot.pollId], {
      total: 1, vote: ballot.clubId, counts: { [ballot.clubId]: 1 },
    });
    net.mock.resetCalls();
  }
});

test("UAT and production use disjoint keys for totals, personal results, votes and limits", async t => {
  const browser = await newBrowser();
  Object.assign(process.env, {
    NODE_ENV: "production", VERCEL: "1", UPSTASH_REDIS_REST_URL: "https://example.invalid",
  });
  const net = t.mock.method(globalThis, "fetch", async (_url: string, _init: RequestInit) =>
    Response.json({ result: POLLS.map(() => [0]) }));

  for (const [environment, scope] of [["preview", "uat"], ["production", "prod"]] as const) {
    process.env.VERCEL_ENV = environment;
    process.env.UPSTASH_REDIS_REST_TOKEN = scope + "-test-token";
    const prefix = "footsimu:" + scope + ":{polls}:";
    const hashes = POLLS.flatMap(({ id }) => [prefix + id + ":votes", prefix + id + ":counts"]);
    assert.equal((await get("", "?totals=1")).status, 200);
    assert.equal((await get(browser)).status, 200);
    assert.equal((await post(browser, first)).status, 200);
    assert.equal(net.mock.callCount(), 3);
    for (const [index, call] of net.mock.calls.entries()) {
      const [endpoint, init] = call.arguments;
      assert.equal(endpoint, "https://example.invalid");
      assert.ok(init);
      assert.equal(new Headers(init.headers).get("authorization"), "Bearer " + scope + "-test-token");
      const [command, , size, rateKey, ...args] = JSON.parse(String(init.body));
      assert.equal(command, "EVAL");
      assert.equal(size, hashes.length + 1);
      assert.deepEqual(args.slice(0, hashes.length), hashes);
      const ratePrefix = prefix + "rate:";
      assert.ok(rateKey.startsWith(ratePrefix));
      if (index === 2) assert.match(rateKey.slice(ratePrefix.length), /^[0-9a-f]{64}$/);
      else assert.equal(rateKey, ratePrefix);
    }
    net.mock.resetCalls();
  }
});

test("weekly Redis keys separate deployments and rounds, sharing the existing rate limiter", async t => {
  const browser = await newBrowser();
  Object.assign(process.env, {
    VERCEL: "1", UPSTASH_REDIS_REST_URL: "https://example.invalid", UPSTASH_REDIS_REST_TOKEN: "test",
  });
  let week = 0;
  t.mock.method(Date, "now", () => weekDeadline(week) - 1);
  const net = t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const [cmd, , size, rateKey, ...args] = JSON.parse(String(init.body));
    const env = process.env.VERCEL_ENV === "preview" ? "uat" : "prod";
    const prefix = "footsimu:" + env + ":{polls}:";
    if (size === 1 && rateKey.endsWith(":counts")) {
      const script = JSON.parse(String(init.body))[1];
      assert.equal(cmd, "EVAL");
      assert.deepEqual(script.match(/redis\.call\("\w+"/g), ['redis.call("HGET"', 'redis.call("HGET"']);
      assert.equal(rateKey, prefix + "battles:" + week + ":" + brazil.id + ":counts");
      assert.deepEqual(args, [10, 9]);
      return Response.json({ result: week ? ["0", "0"] : ["1", "2"] });
    }
    if (size === 1) {
      assert.equal(rateKey, prefix + "battles:clock");
      return Response.json({ result: String(weekDeadline(-1)) });
    }
    const scope = prefix + "battles:" + week + ":";
    assert.equal(cmd, "EVAL");
    assert.equal(size, 2 + 2 * BATTLES.length);
    assert.ok(rateKey.startsWith(prefix + "rate:"));
    assert.deepEqual(args.slice(0, size - 2), BATTLES.flatMap(({ id }) => [scope + id + ":votes", scope + id + ":counts"]));
    assert.equal(args[size - 2], prefix + "battles:history");
    assert.deepEqual(args.slice(size - 1, size + 1), [1, duel.clubs[0].id]);
    assert.deepEqual(args.slice(size + 2, size + 5), [week, "", duel.id]);
    return Response.json({ result: BATTLES.map(() => [0]) });
  });
  for (const env of ["preview", "production"]) {
    process.env.VERCEL_ENV = env;
    for (week = 0; week < 2; week++) {
      assert.equal((await vote(browser, { pollId: duel.id, clubId: duel.clubs[0].id, week })).status, 200);
      assert.deepEqual(await battleScore(brazil, "pt"), week ? ["0,0%", "0,0%"] : ["33,3%", "66,7%"]);
    }
  }
  assert.equal(net.mock.callCount(), 10);
});

test("the first request can seed the archive from pre-existing votes without exposing the record", async t => {
  Object.assign(process.env, {
    VERCEL: "1", VERCEL_ENV: "preview", UPSTASH_REDIS_REST_URL: "https://example.invalid", UPSTASH_REDIS_REST_TOKEN: "test",
  });
  t.mock.method(Date, "now", () => weekDeadline(0) - 1);
  const calls: unknown[][] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const [, , size, ...args] = JSON.parse(String(init.body));
    if (size === 1) return Response.json({ result: String(weekDeadline(-1)) });
    calls.push(args.slice(size));
    return Response.json({ result: calls.length === 1 ? "manifest" : BATTLES.map(() => [7]) });
  });
  const response = await get("", weekly + "&totals=1");
  assert.equal(response.status, 200);
  assert.deepEqual(calls[0], [0, "", 30, 0, "", "", "2027-01-04T00:00:00.000Z"]);
  const manifest = JSON.parse(calls[1]![4] as string);
  assert.equal(manifest.week, 0);
  assert.equal(manifest.opensAt, "2026-12-28T00:00:00.000Z");
  assert.equal(manifest.closesAt, "2027-01-04T00:00:00.000Z");
  assert.equal(manifest.battles.length, BATTLES.length);
  assert.deepEqual(manifest.battles.filter((b: { featured: boolean }) => b.featured).map((b: { id: string }) => b.id),
    [CLUB_BATTLES[0]!.id, PLAYER_BATTLES[0]!.id]);
  for (const [i, battle] of BATTLES.entries()) {
    const saved = manifest.battles[i];
    assert.equal(saved.id, battle.id);
    assert.equal(saved.featured, battle === featuredBattle(0, battle.kind ?? "clubs"));
    assert.equal(saved.country, battle.country);
    const sides = battleSides(battle).map(({ id, name }) => ({ id, name }));
    if (battle.kind === "players") {
      assert.equal(saved.kind, "players");
      assert.equal(saved.nation, battle.nation);
      assert.deepEqual(saved.players, sides);
      assert.ok(!("clubs" in saved));
    } else assert.deepEqual(saved.clubs, sides);
    for (const lang of ["en", "pt", "es"]) {
      assert.ok(saved.labels[lang].question && saved.labels[lang].name);
    }
  }
  const saved = manifest.battles[BATTLES.indexOf(brazil)];
  assert.equal(saved.country, "br");
  assert.equal(saved.nation, "Brazil");
  assert.deepEqual([saved.labels.en.name, saved.labels.pt.name, saved.labels.es.name], ["Brazil", "Brasil", "Brasil"]);
  const captains = manifest.battles[BATTLES.indexOf(germany)];
  assert.equal(captains.country, "de");
  assert.equal(captains.nation, "Germany");
  assert.deepEqual([captains.labels.en.name, captains.labels.pt.name, captains.labels.es.name], ["Germany", "Alemanha", "Alemania"]);
  assert.deepEqual(await response.json(), { week: 0, deadline: weekDeadline(0), serverTime: Date.now(), states: Object.fromEntries(BATTLES.map(b => [b.id, { total: 7 }])) });
});

test("a delayed request cannot reopen a round or submit into a different week", async t => {
  const browser = await newBrowser();
  Object.assign(process.env, {
    VERCEL: "1", VERCEL_ENV: "preview", UPSTASH_REDIS_REST_URL: "https://example.invalid", UPSTASH_REDIS_REST_TOKEN: "test",
  });
  let now = weekDeadline(0) - 1;
  t.mock.method(Date, "now", () => now);
  const net = t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    if (JSON.parse(String(init.body))[2] === 1) return Response.json({ result: String(weekDeadline(-1)) });
    if (now === weekDeadline(0) - 1) {
      now++;
      return Response.json({ result: "manifest" });
    }
    return Response.json({ result: "closed" });
  });
  for (const week of [0, 1]) {
    const response = await vote(browser, { pollId: duel.id, clubId: duel.clubs[0].id, week });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "week_changed" });
  }
  assert.equal(net.mock.calls.filter(c => JSON.parse(String(c.arguments[1]?.body))[2] > 1).length, 2);
});

test("unknown or missing deployment environments never access Redis", async t => {
  const browser = await newBrowser();
  Object.assign(process.env, {
    NODE_ENV: "production", VERCEL: "1",
    UPSTASH_REDIS_REST_URL: "https://example.invalid", UPSTASH_REDIS_REST_TOKEN: "test",
  });
  const net = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  for (const environment of [undefined, "", "development", "prod", "other"]) {
    if (environment === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = environment;
    assert.equal((await get("", "?totals=1")).status, 503);
    assert.equal((await get(browser)).status, 503);
    assert.equal((await post(browser, first)).status, 503);
  }
  assert.equal(net.mock.callCount(), 0);
});
