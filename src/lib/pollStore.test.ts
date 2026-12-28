import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { NextRequest } from "next/server.js";
import { GET, POST } from "../app/api/polls/route.ts";
import { POLLS } from "../config/polls.ts";

const origin = "https://footsimu.com";
const url = origin + "/api/polls";
const pollId = POLLS[0]!.id;
const first = { pollId, clubId: POLLS[0]!.clubs[0]!.id };
const second = { pollId, clubId: POLLS[0]!.clubs[1]!.id };
const get = (cookie = "", query = "") => GET(new NextRequest(url + query, { headers: { cookie } }));
const post = (cookie: string, ballot: unknown, headers = {}) => POST(new NextRequest(url, {
  method: "POST",
  headers: { cookie, origin, "content-type": "application/json", ...headers },
  body: JSON.stringify(ballot),
}));
const newBrowser = async () => (await get()).headers.get("set-cookie")!.split(";")[0]!;

beforeEach(() => {
  // This test file runs in its own Node process. Never touch a real deployment.
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  Object.assign(process.env, { NODE_ENV: "development" });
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
  const other = POLLS[1]!;
  const another = await (await post(bob, { pollId: other.id, clubId: other.clubs[0]!.id })).json();
  assert.equal(another[pollId].total, 2);
  assert.equal(another[other.id].total, 1);
  assert.deepEqual((await (await get(alice)).json())[other.id], { total: 1 });
  const home = await get(alice, "?totals=1");
  assert.equal(home.headers.get("set-cookie"), null);
  assert.match(home.headers.get("cache-control")!, /public/);
  assert.deepEqual((await home.json())[pollId], { total: 2 });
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
  for (const invalid of [null, {}, { pollId, clubId: String(first.clubId) }, { pollId, clubId: POLLS[1]!.clubs[0]!.id }, { ...first, pollId: "other" }]) {
    assert.equal((await post(browser, invalid)).status, 400);
  }
  assert.equal((await (await get(browser)).json())[pollId].vote, undefined);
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
    assert.deepEqual(args.slice(keyCount, keyCount + 2), [1, first.clubId]);
    assert.equal(new Set(args.slice(keyCount + 3)).size, POLLS.length);
    return Response.json({ result: [[1, String(first.clubId), [String(first.clubId), "1"]], [0], [0]] });
  });
  const saved = await post(browser, first, { "x-vercel-forwarded-for": ip });
  assert.equal(saved.status, 200);
  assert.equal(net.mock.callCount(), 1);
  assert.deepEqual((await saved.json())[pollId], { total: 1, vote: first.clubId, counts: { [first.clubId]: 1 } });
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
