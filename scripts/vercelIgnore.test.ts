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

  it("skips stored scores and corrections alone while still deploying registry and code changes", () => {
    const changed = ["src/data/seasons/PL/2026.json", "src/data/overrides/PL.json"];
    assert.equal(decide({ ...main, changed }).build, false);
    assert.equal(decide({ ...main, changed: [...changed, "src/data/registry/fixtures2026.json"] }).build, true);
    assert.equal(decide({ ...main, changed: [...changed, "src/lib/storedSeason.ts"] }).build, true);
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

describe("vercel.json (issues #239, #283 and #334)", () => {
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  const enabled: Record<string, boolean> = config.git.deploymentEnabled;

  /** A minimatch-style branch glob: "**" crosses "/", "*" doesn't, anything else is literal. */
  const matches = (rule: string, branch: string) => {
    const source = rule.split("**").map((part) => part.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*")).join(".*");
    return new RegExp(`^${source}$`).test(branch);
  };
  /** Vercel's rule: an unmatched branch deploys; a matched one deploys if any matching rule is true. */
  const deploys = (branch: string) => {
    const hits = Object.keys(enabled).filter((rule) => matches(rule, branch));
    return hits.length === 0 || hits.some((rule) => enabled[rule]);
  };

  it("keeps the ignored build step", () => {
    assert.equal(config.ignoreCommand, "node scripts/vercel-ignore.mjs");
  });

  it("has the matcher right: * stays within one segment, ** crosses them", () => {
    assert.ok(matches("*", "hotfix") && !matches("*", "feat/x"));
    assert.ok(matches("**", "feat/x") && matches("**", "fix/a/b") && matches("**", "main"));
    assert.ok(matches("claude/*", "claude/x") && !matches("claude/*", "claude/x/y"));
    assert.ok(matches("uat", "uat") && !matches("uat", "uat2"));
  });

  it("creates a Git deployment for main only (#334)", () => {
    assert.equal(typeof enabled, "object", "not a blanket false: main must deploy");
    assert.equal(enabled.main, true);
    assert.ok(deploys("main"));
    for (const branch of ["uat", "feat/home", "fix/a/b", "preview/stadium-hero", "claude/x", "claude/x/y", "bot/snapshot-fixtures", "hotfix", "main2", "mainline", "feat/main"]) {
      assert.equal(deploys(branch), false, branch);
    }
  });

  it("names uat explicitly: it's deployed prebuilt by .github/workflows/deploy-uat.yml (#283)", () => {
    assert.equal(enabled.uat, false);
  });

  it("turns nothing on but main", () => {
    assert.deepEqual(Object.keys(enabled).filter((rule) => enabled[rule]), ["main"]);
  });
});
