import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { refresh, tagsFor, verifyPreview } from "../.github/scripts/uat-season-import.mjs";
import { decide } from "./vercel-ignore.mjs";

const alias = "football-simulator-bay.vercel.app";
const sha = "a".repeat(40);
const env = { UAT_SHA: sha, VERCEL_ORG_ID: "team", VERCEL_PROJECT_ID: "project", VERCEL_TOKEN: "test-only" };
const preview = {
  readyState: "READY", target: null, projectId: "project", alias: [alias],
  meta: { githubCommitRef: "uat", githubCommitSha: sha },
};
const note = {
  code: "PL", year: 2026, cup: false, scope: "update",
  sha: createHash("sha256").update("published").digest("hex"),
};

test("only the deployed UAT commit in this Preview project can be refreshed", async t => {
  for (const override of [
    { target: "production" }, { target: undefined }, { projectId: "other" }, { alias: [] },
    { readyState: "BUILDING" }, { meta: { ...preview.meta, githubCommitRef: "main" } },
    { meta: { ...preview.meta, githubCommitSha: "b".repeat(40) } },
  ]) {
    const get = t.mock.method(globalThis, "fetch", async () => Response.json({ ...preview, ...override }));
    await assert.rejects(verifyPreview(sha, env), /Expected the ready UAT preview/);
    get.mock.restore();
  }
  await assert.rejects(verifyPreview(sha, {}), /credentials/);
});

test("verified changes use Preview only, batch at most 16 tags and keep the token off GitHub", async t => {
  const tags: string[] = [];
  let old = true;
  let waits = 0;
  t.mock.method(globalThis, "fetch", async (input: URL | string, init: RequestInit) => {
    const url = new URL(input);
    assert.equal(init.redirect, "error");
    if (url.origin === "https://raw.githubusercontent.com") {
      assert.equal(init.headers, undefined);
      assert.match(url.pathname, /^\/JorgeHCamara\/FootballSimulator\/season-data\/published\/seasons\/[A-Z0-9]+\/2026.json$/);
      if (old) { old = false; return new Response("stale"); }
      return new Response("published");
    }
    assert.equal(url.origin, "https://api.vercel.com");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer test-only");
    assert.equal(url.searchParams.get("teamId"), "team");
    if (!init.method) {
      assert.equal(url.pathname, "/v13/deployments/" + alias);
      return Response.json(preview);
    }
    assert.equal(url.pathname, "/v1/edge-cache/invalidate-by-tags");
    assert.equal(url.searchParams.get("projectIdOrName"), "project");
    assert.equal(init.method, "POST");
    const batch = JSON.parse(String(init.body));
    assert.equal(batch.target, "preview");
    assert.ok(batch.tags.length > 0 && batch.tags.length <= 16);
    tags.push(...batch.tags);
    return new Response();
  });
  await refresh([note, { ...note, code: "CDF", cup: true },
    ...["BSA", "SA", "PD", "UCL", "BL1"].map(code => ({ ...note, code, scope: "correction" }))],
    env, async () => { waits++; assert.ok(!tags.includes("league:PL")); });
  assert.equal(waits, 1);
  assert.equal(tags.length, 23);
  assert.ok(tags.includes("cup:CDF") && !tags.includes("league:CDF"));
  assert.ok(tags.includes("odds-archive:BSA") && tags.includes("match-settled:BSA"));
  assert.deepEqual(tags.filter(tag => tag.includes(":PL")), ["league:PL", "league:PL-outlook"]);
});

test("empty, forged or stale publications cannot invalidate a cache", async t => {
  const get = t.mock.method(globalThis, "fetch", async () => new Response("previous"));
  await refresh([], env);
  for (const invalid of [{ code: "../PL" }, { scope: "all" }, { year: 2027 }, { cup: 1 }, { sha: "wrong" }])
    assert.throws(() => tagsFor({ ...note, ...invalid }));
  assert.equal(get.mock.callCount(), 0);
  await assert.rejects(refresh([note], env, async () => {}), /Unconfirmed publications/);
  assert.equal(get.mock.callCount(), 8);
});

test("a temporary Vercel error retries the same preview request", async t => {
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    if (!init.method) return typeof url === "string" ? new Response("published") : Response.json(preview);
    requests.push(String(init.body));
    return new Response(null, { status: requests.length === 1 ? 503 : 200 });
  });
  await refresh([note], env, async () => {});
  assert.equal(requests.length, 2);
  assert.equal(requests[0], requests[1]);
});

test("failed invalidation is visible and never falls back to a site URL", async t => {
  const get = t.mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    if (init.method === "POST") return new Response(null, { status: 403 });
    return typeof url === "string" ? new Response("published") : Response.json(preview);
  });
  await assert.rejects(refresh([note], env), /403/);
  assert.equal(get.mock.callCount(), 3);
});

test("the bridge stops on promotion and rejects dispatches from other branches", t => {
  const cwd = mkdtempSync(join(tmpdir(), "uat-bridge-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, ".github/workflows"), { recursive: true });
  writeFileSync(join(cwd, ".github/workflows/import-seasons.yml"), "");
  const plan = (ref: string) => spawnSync(process.execPath, [resolve(".github/scripts/uat-season-import.mjs"), "plan"],
    { cwd, encoding: "utf8", env: { GITHUB_REF: ref } });
  assert.equal(plan("refs/heads/uat").status, 1);
  const result = plan("refs/heads/main");
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Skipping/);
});

test("the temporary workflow and pending snapshots do not redeploy production", () => {
  const changed = [".github/workflows/uat-season-import.yml", ".github/scripts/uat-season-import.mjs",
    ".github/uat-scheduler/worker.mjs", ".github/uat-scheduler/wrangler.json", ".github/uat-scheduler/README.md",
    "scripts/uatScheduler.test.ts", "scripts/vercel-ignore.mjs", "scripts/uatSeasonImport.test.ts", "src/data/snapshots/PL.json"];
  const main = { ref: "main", previous: "abc1234", changed };
  assert.equal(decide(main).build, false);
  for (const file of ["src/lib/seasonStore.ts", "src/data/seasons/PL/2026.json", "vercel.json", ".github/workflows/other.yml"])
    assert.equal(decide({ ...main, changed: [...changed, file] }).build, true);
});
