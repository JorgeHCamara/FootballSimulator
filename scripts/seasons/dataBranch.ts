import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seasonPath, SEASON_BRANCH } from "../../src/lib/seasonFiles.ts";

const ref = "refs/heads/" + SEASON_BRANCH;
// This parentless branch does not inherit main's preview protections.
const guard = JSON.stringify({ git: { deploymentEnabled: { [SEASON_BRANCH]: false, "*": false, "**": false } } }) + "\n";

// Use a temporary index. Neither the application's checkout nor its index is
// staged, even for the very first (parentless) publication.
export function dataBranch(cwd: string) {
  const git = (args: string[], index?: string, input?: string) => execFileSync("git", args, {
    cwd, encoding: "utf8", input, env: index ? { ...process.env, GIT_INDEX_FILE: index } : process.env,
  });
  const [head] = git(["ls-remote", "--heads", "origin", ref]).split(/\s/);
  if (head) {
    git(["fetch", "--quiet", "--no-tags", "--depth=1", "origin", ref]);
    if (git(["rev-parse", "FETCH_HEAD"]).trim() !== head) throw new Error("Data branch changed during fetch");
  }
  const paths = head ? git(["ls-tree", "-r", "--name-only", head]).trim().split("\n") : [];
  if (paths.some(path => path !== "vercel.json" && !/^published\/seasons\/[A-Z0-9]+\/\d{4}\.json$/.test(path)))
    throw new Error("Unexpected files on data branch");
  if (head && (!paths.includes("vercel.json") || git(["show", head + ":vercel.json"]) !== guard))
    throw new Error("Missing or changed data branch deployment guard");
  const files = new Map<string, string>();
  return {
    exists: Boolean(head),
    read(code: string, year: number) {
      const path = seasonPath(code, year);
      return paths.includes(path) ? git(["show", head + ":" + path]) : undefined;
    },
    stage(code: string, year: number, text: string) {
      files.set(seasonPath(code, year), text);
    },
    push() {
      if (!files.size) return;
      const dir = mkdtempSync(join(tmpdir(), "footsimu-publish-"));
      const index = join(dir, "index");
      try {
        git(["read-tree", head || "--empty"], index);
        if (!head) files.set("vercel.json", guard);
        for (const [path, text] of files) {
          const blob = git(["hash-object", "-w", "--stdin"], index, text).trim();
          git(["update-index", "--add", "--cacheinfo", "100644", blob, path], index);
        }
        const tree = git(["write-tree"], index).trim();
        if (head && tree === git(["rev-parse", head + "^{tree}"]).trim()) return;
        const commit = git(["-c", "user.name=github-actions[bot]", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
          "commit-tree", tree, ...(head ? ["-p", head] : []), "-m", "Update " + [...files.keys()].join(", ")], index).trim();
        // Plain push only. A concurrent change must be re-imported against
        // the new tip instead of overwriting it with stale provider data.
        git(["push", "--quiet", "origin", commit + ":" + ref]);
        return commit;
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}
