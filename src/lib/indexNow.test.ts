import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { INDEXNOW_ENDPOINT, INDEXNOW_HOST, INDEXNOW_KEY, INDEXNOW_ORIGIN, INDEXNOW_TIMEOUT_MS, indexNowKey, indexNowKeyLocation } from "../config/indexNow.ts";
import {
  filterIndexNowUrls,
  indexNowCodesFromRefresh,
  indexNowCoreUrls,
  indexNowLeagueUrls,
  indexNowPayload,
  indexNowUrlsForRefresh,
  isIndexNowUrl,
  isProductionIndexNowEnv,
  isProductionIndexNowSite,
  pingIndexNow,
} from "./indexNow.ts";

const u = (path: string) => `${INDEXNOW_ORIGIN}${path}`;

describe("IndexNow key", () => {
  it("is a 32-character lowercase hex string served as public/{key}.txt", () => {
    assert.match(INDEXNOW_KEY, /^[a-f0-9]{32}$/);
    assert.equal(readFileSync(new URL(`../../public/${INDEXNOW_KEY}.txt`, import.meta.url), "utf8"), INDEXNOW_KEY);
    assert.equal(indexNowKeyLocation(), `${INDEXNOW_ORIGIN}/${INDEXNOW_KEY}.txt`);
  });

  it("uses INDEXNOW_KEY when it is a 32-character lowercase hex string, otherwise the static key", () => {
    assert.equal(indexNowKey(undefined), INDEXNOW_KEY);
    assert.equal(indexNowKey(""), INDEXNOW_KEY);
    assert.equal(indexNowKey("not-a-key"), INDEXNOW_KEY);
    assert.equal(indexNowKey("ABCDEF0123456789ABCDEF0123456789"), INDEXNOW_KEY);
    assert.equal(indexNowKey("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    assert.equal(indexNowKeyLocation("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), `${INDEXNOW_ORIGIN}/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.txt`);
  });
});

describe("IndexNow production-only guard", () => {
  it("accepts only https://footsimu.com", () => {
    assert.equal(isProductionIndexNowSite("https://footsimu.com"), true);
    assert.equal(isProductionIndexNowSite("https://footsimu.com/"), true);
    for (const site of [
      undefined,
      "",
      "http://footsimu.com",
      "https://www.footsimu.com",
      "https://football-simulator-bay.vercel.app",
      "https://footsimu-uat.vercel.app",
      "http://localhost:3000",
      "https://footsimu.com/en",
    ]) {
      assert.equal(isProductionIndexNowSite(site), false, String(site));
    }
  });

  it("refuses preview, uat and local Vercel environments", () => {
    assert.equal(isProductionIndexNowEnv({}), true);
    assert.equal(isProductionIndexNowEnv({ VERCEL_ENV: "production" }), true);
    assert.equal(isProductionIndexNowEnv({ VERCEL_ENV: "preview" }), false);
    assert.equal(isProductionIndexNowEnv({ VERCEL_ENV: "development" }), false);
    assert.equal(isProductionIndexNowEnv({ VERCEL: "1" }), false);
  });
});

describe("IndexNow URL filtering", () => {
  it("allows the core pages and canonical competition pages", () => {
    assert.deepEqual(indexNowCoreUrls(), [
      u("/en"), u("/en/career"), u("/en/fan-leagues"),
      u("/pt"), u("/pt/career"), u("/pt/fan-leagues"),
      u("/es"), u("/es/career"), u("/es/fan-leagues"),
    ]);
    assert.deepEqual(indexNowLeagueUrls(["PL"]), [u("/en/premier-league"), u("/pt/premier-league"), u("/es/premier-league")]);
    assert.deepEqual(indexNowLeagueUrls(["fac"]), indexNowLeagueUrls(["FAC"]));
    for (const path of ["/en", "/pt/career", "/es/fan-leagues", "/es/premier-league", "/en/fa-cup", "/pt/champions-league"]) {
      assert.equal(isIndexNowUrl(u(path)), true, path);
    }
  });

  it("drops club, match, chance, report, legal and non-canonical addresses", () => {
    for (const url of [
      u("/en/premier-league/team/arsenal"),
      u("/en/fan-leagues/club/123"),
      u("/pt/fan-leagues#club-123"),
      u("/en/premier-league/match/arsenal-vs-chelsea-2026-12-26"),
      u("/en/premier-league/chances/title"),
      u("/en/premier-league/team/arsenal/chances/title"),
      u("/en/premier-league/odds"),
      u("/en/odds"),
      u("/en/about"),
      u("/en/privacy"),
      u("/en/contact"),
      u("/premier-league"),
      `${u("/en/premier-league")}?utm=1`,
      "https://www.footsimu.com/en",
      "http://footsimu.com/en",
      "https://football-simulator-bay.vercel.app/en",
    ]) {
      assert.equal(isIndexNowUrl(url), false, url);
    }
    assert.deepEqual(
      filterIndexNowUrls([u("/en"), u("/en/premier-league/team/arsenal"), u("/en"), u("/en/premier-league"), "not a url"]),
      [u("/en"), u("/en/premier-league")],
    );
  });

  it("builds the refresh list from core pages and the competitions that changed", () => {
    const urls = indexNowUrlsForRefresh(["PL", "UCL"]);
    assert.ok(urls.includes(u("/en")));
    assert.ok(urls.includes(u("/es/career")));
    assert.ok(urls.includes(u("/pt/fan-leagues")));
    assert.ok(urls.includes(u("/pt/premier-league")));
    assert.ok(urls.includes(u("/en/champions-league")));
    assert.equal(urls.some((url) => url.includes("/team/") || url.includes("/match/") || url.includes("/chances/")), false);
    assert.deepEqual(indexNowCodesFromRefresh({ refreshed: ["pl"], continental: { refreshed: ["UCL"] }, cups: { refreshed: ["FAC"] } }), ["PL", "UCL", "FAC"]);
    assert.deepEqual(indexNowCodesFromRefresh({ published: "snapshots:PL:abc,xg:BSA:def" }), ["PL", "BSA"]);
  });
});

describe("IndexNow payload and ping", () => {
  it("posts host, key, keyLocation and urlList", () => {
    const urls = indexNowUrlsForRefresh(["PL"]);
    assert.deepEqual(indexNowPayload(urls), {
      host: INDEXNOW_HOST,
      key: INDEXNOW_KEY,
      keyLocation: `${INDEXNOW_ORIGIN}/${INDEXNOW_KEY}.txt`,
      urlList: urls,
    });
    assert.equal(INDEXNOW_ENDPOINT, "https://api.indexnow.org/indexnow");
    assert.equal(INDEXNOW_TIMEOUT_MS, 5_000);
  });

  it("does not call IndexNow off production", async () => {
    let called = 0;
    const fetchImpl = (async () => {
      called += 1;
      return new Response("ok", { status: 200 });
    }) as typeof fetch;
    const preview = await pingIndexNow({ site: "https://football-simulator-bay.vercel.app", leagueCodes: ["PL"], fetchImpl, env: {} });
    const local = await pingIndexNow({ site: "http://localhost:3000", leagueCodes: ["PL"], fetchImpl, env: {} });
    const uat = await pingIndexNow({ site: INDEXNOW_ORIGIN, leagueCodes: ["PL"], fetchImpl, env: { VERCEL_ENV: "preview" } });
    assert.equal(called, 0);
    assert.equal(preview.skipped, "not-production");
    assert.equal(local.skipped, "not-production");
    assert.equal(uat.skipped, "not-production");
  });

  it("sends one batched POST on production and never throws on HTTP errors or timeouts", async () => {
    const bodies: unknown[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      assert.equal(String(input), INDEXNOW_ENDPOINT);
      assert.equal(init?.method, "POST");
      bodies.push(JSON.parse(String(init?.body)));
      return new Response("nope", { status: 500 });
    }) as typeof fetch;
    const failed = await pingIndexNow({ site: INDEXNOW_ORIGIN, leagueCodes: ["PL"], fetchImpl, env: {} });
    assert.equal(failed.sent, false);
    assert.equal(failed.status, 500);
    assert.equal(bodies.length, 1);
    assert.deepEqual(bodies[0], indexNowPayload(indexNowUrlsForRefresh(["PL"])));

    const timedOut = await pingIndexNow({
      site: INDEXNOW_ORIGIN,
      leagueCodes: ["PL"],
      env: {},
      fetchImpl: (async () => {
        throw new Error("The operation was aborted due to timeout");
      }) as typeof fetch,
    });
    assert.equal(timedOut.sent, false);
  });
});
