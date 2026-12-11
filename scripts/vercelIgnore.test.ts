import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
// @ts-expect-error a plain script, run by Vercel before anything is installed
import { decide } from "./vercel-ignore.mjs";

describe("the ignored build step", () => {
  const main = { ref: "main", previous: "abc1234" };

  it("skips main's commits that only change published data", () => {
    assert.equal(decide({ ...main, changed: ["src/data/snapshots/PL.json", "src/data/xg/PL.json"] }).build, false);
  });

  it("builds when anything else changed since the last deployment, however many data commits came after", () => {
    assert.equal(decide({ ...main, changed: ["src/data/snapshots/PL.json", "src/lib/espn.ts"] }).build, true);
    assert.equal(decide({ ...main, changed: ["src/data/priors/PL.json"] }).build, true);
    assert.equal(decide({ ...main, changed: ["src/data/snapshots.ts"] }).build, true);
  });

  it("builds main whenever it can't be sure", () => {
    assert.equal(decide({ ref: "main", previous: undefined, changed: ["src/data/xg/PL.json"] }).build, true);
    assert.equal(decide({ ...main, changed: undefined }).build, true);
    // A redeploy of the commit already live (a new environment variable): nothing differs, and it must build.
    assert.equal(decide({ ...main, changed: [] }).build, true);
  });

  it("skips uat, whatever changed: it's built on GitHub Actions and deployed prebuilt (issue #200)", () => {
    for (const changed of [["src/lib/espn.ts"], ["src/data/snapshots/PL.json"], ["src/data/xg/PL.json"], [], undefined]) {
      const { build, why } = decide({ ref: "uat", previous: "abc1234", changed });
      assert.equal(build, false, JSON.stringify(changed));
      assert.match(why, /^branch uat: built on GitHub Actions \(prebuilt deploy\), skipped here$/);
    }
    assert.equal(decide({ ref: "uat", previous: undefined, changed: undefined }).build, false);
  });

  it("skips every other branch", () => {
    for (const ref of ["claude/relaxed-cannon-scftgy", "claude/gallant-feynman-pjg57a-monthly-fixtures", "bot/snapshot-fixtures", "redesign/home-matchday-hub", "fix/odds-rounding"])
      assert.equal(decide({ ref, previous: "abc1234", changed: ["src/lib/espn.ts"] }).build, false, ref);
  });

  it("matches main exactly: a near-miss name is skipped", () => {
    for (const ref of ["uat-preview", "main-backup", "UAT", "Main", "feature/main", " uat"])
      assert.equal(decide({ ref, previous: "abc1234", changed: ["src/lib/espn.ts"] }).build, false, JSON.stringify(ref));
  });

  it("builds when the branch isn't known (a production deploy is never skipped on a guess)", () => {
    assert.equal(decide({ ref: undefined, previous: "abc1234", changed: ["src/lib/espn.ts"] }).build, true);
    assert.equal(decide({ ref: "", previous: undefined, changed: undefined }).build, true);
  });
});

describe("vercel.json (issues #239 and #283)", () => {
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));

  it("keeps the ignored build step", () => {
    assert.equal(config.ignoreCommand, "node scripts/vercel-ignore.mjs");
  });

  it("creates no Git deployment for claude/* branches (one level or deeper) and uat, and for no other branch", () => {
    // A glob's * doesn't cross a "/", ** does: both patterns, so neither claude/x nor claude/x/y deploys.
    // uat is deployed prebuilt by .github/workflows/deploy-uat.yml; its Git deployment was only ever cancelled (#283).
    assert.deepEqual(config.git.deploymentEnabled, { "claude/*": false, "claude/**": false, uat: false });
  });

  it("never turns off main (the production build), and has no blanket rule", () => {
    const enabled = config.git.deploymentEnabled;
    assert.equal(typeof enabled, "object", "not a blanket false");
    assert.notEqual(enabled.main, false, "main is not turned off");
    for (const rule of Object.keys(enabled)) {
      if (enabled[rule] !== false) continue;
      assert.ok(!(rule === "*" || rule === "**" || (rule.endsWith("*") && "main".startsWith(rule.slice(0, -1)))), `${rule} would match main`);
    }
  });

  it("turns off uat by its exact name only (no pattern that could reach other branches)", () => {
    assert.equal(config.git.deploymentEnabled.uat, false);
    assert.ok(!Object.keys(config.git.deploymentEnabled).some((rule) => rule !== "uat" && rule.startsWith("uat")));
  });
});

