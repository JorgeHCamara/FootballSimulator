// Vercel's "ignored build step" (vercel.json's ignoreCommand): exit 0 to skip
// the build, 1 to build.
//
// The daily job commits new odds snapshots and xG to main
// (.github/workflows/odds-snapshots.yml). The running site reads those files
// from the repository itself (src/lib/publishedData.ts), so a commit that
// changes nothing else doesn't need a deployment, and a deployment isn't
// free: it starts Vercel's page cache afresh, and every page of the site is
// then rebuilt on its next visit.
//
// main is skipped only when just data or the UAT import tooling changed
// since the last deployment of main that succeeded (VERCEL_GIT_PREVIOUS_SHA,
// not just the last commit: a code change whose own build was cancelled or
// failed is still built with the next commit). Anything else on main builds:
// a first deployment, a redeploy of the same commit, a comparison that can't
// be made.
//
// Previews cost build minutes too, and even a skipped Git build still creates a
// deployment (shown as Canceled, "Ignored Build Step") that starts a build
// machine and is billed as Build CPU Minutes. vercel.json's
// git.deploymentEnabled therefore lets Vercel create a Git deployment for main
// only (issue #334): "main": true, then "*": false (one-segment names such as
// hotfix) and "**": false (names with a "/", such as feat/x or fix/a/b, since
// a glob's * doesn't cross a "/"). Vercel matches the keys as minimatch globs,
// and a branch that matches several rules deploys if any of them is true, so
// main deploys and every other branch doesn't. "uat": false stays named for
// readability (issue #283): uat, where the owner reviews merged work, is built
// on GitHub Actions and uploaded as a prebuilt deployment
// (.github/workflows/deploy-uat.yml, issue #200), and deploymentEnabled governs
// only deployments Vercel starts from Git, not `vercel deploy --prebuilt`.
// Earlier rules only named claude/* (issue #239) and uat, so feat/*, fix/*,
// preview/* and bot/* still got a Git deployment that this script cancelled.
// The rule holds for a push only once its commit contains this vercel.json.
//
// To roll back, remove the "*" and "**" lines (and "main", which then does
// nothing): every branch but uat gets a Git deployment again, and this script
// skips all but main. This script stays as the second guard: main's data-only
// commits, and any branch should those lines go. Pull requests still get
// typecheck, the unit tests and `next build` from GitHub Actions
// (.github/workflows/ci.yml). Branch names are matched exactly; a
// commit whose branch isn't known builds.

import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** The folders the running site reads from the repository instead of from its own build. */
export const PUBLISHED_FOLDERS = ["src/data/snapshots/", "src/data/xg/"];

/**
 * Whether to build, and why: `changed` is every file that differs between the
 * last deployed commit and this one (undefined when it couldn't be worked out).
 */
export function decide({ ref, previous, changed }) {
  if (!ref) return { build: true, why: "branch unknown: built, never skipped on a guess" };
  if (ref === "uat") return { build: false, why: "branch uat: built on GitHub Actions (prebuilt deploy), skipped here" };
  if (ref !== "main") return { build: false, why: `branch ${ref}: only main is built here (uat on GitHub Actions; GitHub Actions checks the pull request)` };
  if (!previous) return { build: true, why: "no earlier deployment to compare with" };
  if (!changed) return { build: true, why: "the changes since the last deployment couldn't be listed" };
  if (changed.length === 0) return { build: true, why: "nothing changed since the last deployment (a redeploy)" };
  // The temporary scheduler lives on main so GitHub will run it. None of
  // these files is shipped with the site. Keep the exception path-specific.
  const tooling = new Set([
    ".github/workflows/uat-season-import.yml",
    ".github/scripts/uat-season-import.mjs",
    ".github/uat-scheduler/worker.mjs",
    ".github/uat-scheduler/wrangler.json",
    ".github/uat-scheduler/README.md",
    "scripts/uatScheduler.test.ts",
    "scripts/uatSeasonImport.test.ts",
    "scripts/vercel-ignore.mjs",
  ]);
  const other = changed.filter((file) => !tooling.has(file) && !PUBLISHED_FOLDERS.some((folder) => file.startsWith(folder)));
  if (other.length) return { build: true, why: `${other.length} file(s) outside published data and UAT tooling changed, e.g. ${other[0]}` };
  return { build: false, why: `only published data or UAT tooling changed (${changed.length} file(s))` };
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

/** The files that differ between a commit and HEAD, or undefined when git can't say. */
function changedSince(previous, env) {
  const names = () => git("diff", "--name-only", previous, "HEAD").split("\n").filter(Boolean);
  try {
    return names();
  } catch {
    // The build's clone is shallow: the last deployed commit may not be in it. Its tree is all the comparison needs.
    try {
      const owner = env.VERCEL_GIT_REPO_OWNER;
      const repo = env.VERCEL_GIT_REPO_SLUG;
      if (env.VERCEL_GIT_PROVIDER !== "github" || !owner || !repo) return undefined;
      git("fetch", "--depth=1", `https://github.com/${owner}/${repo}.git`, previous);
      return names();
    } catch {
      return undefined;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const previous = /^[0-9a-f]{7,40}$/.test(env.VERCEL_GIT_PREVIOUS_SHA ?? "") ? env.VERCEL_GIT_PREVIOUS_SHA : undefined;
  const ref = env.VERCEL_GIT_COMMIT_REF;
  const { build, why } = decide({ ref, previous, changed: ref === "main" && previous ? changedSince(previous, env) : undefined });
  console.log(`${build ? "Building" : "Skipping the build"}: ${why}.`);
  process.exit(build ? 1 : 0);
}
