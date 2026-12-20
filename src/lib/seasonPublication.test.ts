import assert from "node:assert/strict";
import { test } from "node:test";
import { notify } from "../../scripts/seasons/publish.ts";
import { getLeagueByCode } from "../config/leagues.ts";
import season from "../data/seasons/PL/2026.json" with { type: "json" };
import overrides from "../data/overrides/PL.json" with { type: "json" };
import { archiveTag } from "./archiveTag.ts";
import { cacheOnly, isNotCached } from "./cacheOnly.ts";
import { sha256 } from "./publishedData.ts";
import { announceSeason } from "./refreshRun.ts";
import { withRequestScope } from "./requestScope.ts";
import { SEASON_BRANCH_URL, seasonPath } from "./seasonFiles.ts";
import { readStoredSeason, usesSeasonBranch } from "./seasonStore.ts";
import { matchSettledTag } from "./settledMatch.ts";
import { dataTag, outlookTag } from "./sharedOutlook.ts";

const env = { FOOTSIMU_SEASON_URL: "data", FOOTSIMU_STORED_SEASONS: "PL:2026" };
const text = JSON.stringify({ season, overrides: { ...overrides, deductions: { 359: 2 } } });
const url = SEASON_BRANCH_URL + "/" + seasonPath("PL", 2026);
const notice = { code: "PL", year: 2026, sha: sha256(text), scope: "update" } as const;
const param = "season:PL:2026:" + notice.sha + ":update";

test("hosted previews, production and Actions read publications by default, with explicit rollback", () => {
  for (const env of [{ VERCEL_ENV: "production" }, { VERCEL_ENV: "preview" }, { FOOTSIMU_SEASON_URL: "data" }]) {
    assert.ok(usesSeasonBranch("PL", 2026, env));
    assert.ok(usesSeasonBranch("CDF", 2026, env));
    assert.ok(usesSeasonBranch("UCL", 2026, env));
    assert.ok(!usesSeasonBranch("PL", 2027, env));
    assert.ok(!usesSeasonBranch("PL", 2026, { ...env, FOOTSIMU_SAMPLE_DATA: "1" }));
    assert.ok(!usesSeasonBranch("PL", 2026, { ...env, FOOTSIMU_STORED_SEASONS: "CDF:2026" }));
    assert.ok(!usesSeasonBranch("PL", 2026, { ...env, FOOTSIMU_SEASON_URL: "off" }));
  }
  assert.ok(!usesSeasonBranch("PL", 2026, { VERCEL_ENV: "production", FOOTSIMU_DATA_URL: "https://example.org" }));
  assert.ok(!usesSeasonBranch("PL", 2026, {}));
});

test("a stored season and corrections share one public read, refused on a cache-only miss", async t => {
  const original = process.env;
  process.env = { ...original, ...env };
  t.after(() => { process.env = original; });
  const mock = t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
    assert.equal(input, url);
    assert.equal(init.headers, undefined);
    return new Response(text);
  });
  const read = () => readStoredSeason(getLeagueByCode("PL")!, 2026);
  await assert.rejects(cacheOnly(read), isNotCached);
  assert.equal(mock.mock.callCount(), 0);
  await withRequestScope(async () => {
    const [a, b] = await Promise.all([read(), read()]);
    assert.equal(a, b);
    assert.equal(a.data.deductions?.[359], 2);
  });
  assert.equal(mock.mock.callCount(), 1);
});

test("stale, invalid or disabled season notifications cannot evict data", async () => {
  const deps = { env, expire: () => assert.fail("unexpected invalidation"), fetcher: async () => new Response("{}") };
  assert.equal((await announceSeason(param, deps)).state, "pending");
  assert.equal((await announceSeason(param.replace(notice.sha, sha256("{}")), deps)).state, "unavailable");
  assert.equal((await announceSeason(param.replace("2026", "2027"), deps)).state, "invalid");
  assert.equal((await announceSeason(param, { ...deps, env: {} })).state, "disabled");
});

test("the job waits for GitHub and authenticates only to the site, expiring the affected league", async () => {
  const site = "https://example.org";
  const tags: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    if (String(input) === url) {
      assert.equal(init?.headers, undefined);
      return new Response(text);
    }
    const endpoint = new URL(String(input));
    assert.equal(endpoint.origin + endpoint.pathname, site + "/api/revalidate/leagues");
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer secret");
    assert.equal(init?.redirect, "error");
    const result = await announceSeason(endpoint.searchParams.get("publish")!, {
      env, expire: tag => tags.push(tag), fetcher,
    });
    return Response.json(result);
  };
  assert.equal(await notify(notice, site, "secret", async input => {
    assert.equal(String(input), url);
    return new Response("stale");
  }), false);
  assert.equal(await notify(notice, site, "secret", fetcher), true);
  assert.deepEqual(tags, [dataTag("PL"), outlookTag("PL")]);
  tags.length = 0;
  assert.equal(await notify({ ...notice, scope: "correction" }, site, "secret", fetcher), true);
  assert.deepEqual(tags, [dataTag("PL"), outlookTag("PL"), archiveTag("PL"), matchSettledTag("PL")]);
});
