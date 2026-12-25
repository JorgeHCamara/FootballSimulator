import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { recentPublication } from "../.github/scripts/uat-season-import.mjs";
import worker, { dispatch } from "../.github/uat-scheduler/worker.mjs";

test("Worker dispatches only the UAT bridge on main twice an hour", async t => {
  const config = JSON.parse(readFileSync(".github/uat-scheduler/wrangler.json", "utf8"));
  assert.deepEqual(config.triggers.crons, ["2,32 * * * *"]);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.routes, undefined);
  assert.equal("fetch" in worker, false);
  const calls = t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
    assert.equal(input, "https://api.github.com/repos/JorgeHCamara/FootballSimulator/actions/workflows/uat-season-import.yml/dispatches");
    assert.equal(init.redirect, "manual");
    assert.equal(init.method, "POST");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer test-only");
    assert.deepEqual(JSON.parse(String(init.body)), { ref: "main", inputs: { dry_run: false } });
    return new Response(null, { status: 204 });
  });
  await worker.scheduled({}, { UAT_DISPATCH_TOKEN: "test-only" });
  await assert.rejects(dispatch(""), /Missing/);
  assert.equal(calls.mock.callCount(), 1);
});

test("transient dispatch failures retry with a bound and permanent failures surface immediately", async () => {
  const delays: number[] = [];
  let calls = 0;
  const run = (status: number) => dispatch("test", async () => {
    calls++;
    if (status === 0) throw new Error("offline");
    return new Response(null, { status });
  }, async (ms: number) => { delays.push(ms); });
  await assert.rejects(run(302), /302/);
  await assert.rejects(run(403), /403/);
  assert.equal(calls, 2);
  for (const status of [0, 429, 503]) {
    delays.length = 0;
    await assert.rejects(run(status), /GitHub UAT dispatch/);
    assert.deepEqual(delays, [5000, 10000]);
  }
  let attempts = 0;
  await dispatch("test", async () => new Response(null, { status: ++attempts === 1 ? 502 : 204 }), async () => {});
  assert.equal(attempts, 2);
});

const now = Date.parse("2026-12-23T15:07:00Z");
const sha = "a".repeat(40);
const job = { name: "Publish UAT " + sha, started_at: "2026-12-23T15:02:00Z", conclusion: "success" };
const run = { id: 123, head_branch: "main", conclusion: "success", event: "workflow_dispatch" };

function check(jobs: object[], history = [run], time = now) {
  return recentPublication(sha, "test-only", time, async (input: string, init: RequestInit) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://api.github.com");
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer test-only");
    if (url.pathname.endsWith("/runs/123/jobs")) return Response.json({ jobs });
    assert.equal(url.pathname, "/repos/JorgeHCamara/FootballSimulator/actions/workflows/uat-season-import.yml/runs");
    assert.equal(url.searchParams.get("branch"), "main");
    assert.equal(url.searchParams.get("status"), "success");
    return Response.json({ workflow_runs: history });
  });
}

test("either trigger satisfies the UTC half hour, even when there was no data diff", async () => {
  assert.equal(await check([job]), true);
  assert.equal(await check([job], [{ ...run, event: "schedule" }]), true);
  assert.equal(await check([job], [run], Date.parse("2026-12-23T15:30Z")), false);
  assert.equal(await check([{ ...job, started_at: "2026-12-23T15:00Z" }]), true);
});

test("dry runs, skips, failures, old deployments and unrelated branches cannot suppress publication", async t => {
  const warnings = t.mock.method(console, "warn", () => {});
  for (const patch of [{ name: "Validate UAT " + sha }, { conclusion: "skipped" },
    { conclusion: "failure" }, { name: "Publish UAT other" }])
    assert.equal(await check([{ ...job, ...patch }]), false);
  for (const patch of [{ head_branch: "uat" }, { conclusion: "failure" }, { event: "push" }])
    assert.equal(await check([job], [{ ...run, ...patch }]), false);
  assert.equal(await check([]), false);
  assert.equal(await check([job], [run], now + 3600000), false);
  assert.match(String(warnings.mock.calls.at(-1)?.arguments[0]), /last hour/);
  await assert.rejects(recentPublication(sha, "test", now, async () => new Response(null, { status: 503 })), /503/);
});
