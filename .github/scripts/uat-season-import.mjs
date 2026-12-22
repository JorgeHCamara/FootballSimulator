// Temporary bridge from main to the deployed UAT importer. The two Vercel
// operations run on separate read-only runners that never load UAT code.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const alias = "football-simulator-bay.vercel.app";
const root = "https://raw.githubusercontent.com/JorgeHCamara/FootballSimulator/season-data/published/seasons/";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const output = (name, value) => appendFileSync(process.env.GITHUB_OUTPUT, name + "=" + value + "\n");

async function vercel(path, env, body, wait = sleep) {
  const { VERCEL_ORG_ID: teamId, VERCEL_PROJECT_ID: project, VERCEL_TOKEN: token } = env;
  if (!teamId || !project || !token) throw new Error("Missing UAT deployment credentials");
  const url = new URL("https://api.vercel.com" + path);
  url.searchParams.set("teamId", teamId);
  if (body) url.searchParams.set("projectIdOrName", project);
  // Repeating a no-change import will not generate another notice, so
  // retry transient API failures here before surfacing a failed refresh.
  for (let attempt = 0; ; attempt++) {
    if (attempt) await wait(5000 * attempt);
    let response;
    try {
      response = await fetch(url, {
        redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        ...(body && { method: "POST", body: JSON.stringify(body) }),
      });
    } catch (error) {
      if (attempt >= 2) throw error;
      continue;
    }
    if (response.ok) return response;
    if (attempt >= 2 || (response.status !== 429 && response.status < 500))
      throw new Error("Vercel " + path + " returned " + response.status);
  }
}

export async function verifyPreview(sha, env) {
  const response = await vercel("/v13/deployments/" + alias, env);
  const deployment = await response.json();
  if (!/^[a-f0-9]{40}$/.test(sha) || deployment.readyState !== "READY" ||
      deployment.target !== null || !deployment.alias?.includes(alias) ||
      (deployment.projectId ?? deployment.project?.id) !== env.VERCEL_PROJECT_ID ||
      deployment.meta?.githubCommitRef !== "uat" || deployment.meta.githubCommitSha !== sha)
    throw new Error("Expected the ready UAT preview at the current uat commit");
}

async function plan() {
  if (existsSync(".github/workflows/import-seasons.yml") || existsSync("scripts/seasons/publish.ts")) {
    console.log("Permanent importer on main. Skipping the temporary workflow.");
    return;
  }
  const sha = git("ls-remote", "--exit-code", "origin", "refs/heads/uat").split(/\s/)[0];
  await verifyPreview(sha, process.env);
  output("sha", sha);
}

async function runImport() {
  if (git("rev-parse", "HEAD") !== process.env.UAT_SHA) throw new Error("UAT checkout changed");
  // Also check current main on delayed jobs or re-runs of just this job.
  git("fetch", "--quiet", "--no-tags", "--depth=1", "origin", "refs/heads/main");
  if (git("ls-tree", "--name-only", "FETCH_HEAD", ".github/workflows/import-seasons.yml", "scripts/seasons/publish.ts")) {
    console.log("Main has taken over season imports.");
    return;
  }
  git("ls-remote", "--exit-code", "origin", "refs/heads/season-data");
  const load = file => import(pathToFileURL(resolve(file)).href);
  const { SEASON_BRANCH, storedKeys, cupLayouts } = await load("src/lib/seasonFiles.ts");
  if (SEASON_BRANCH !== "season-data") throw new Error("Unexpected publication branch");
  const { publishSeasons } = await load("scripts/seasons/publish.ts");
  const { espnImporter, footballDataImporter } = await load("scripts/seasons/importers.ts");
  const sources = [espnImporter];
  if (process.env.FOOTBALL_DATA_API_KEY) sources.push(footballDataImporter(process.env.FOOTBALL_DATA_API_KEY));
  // Calling the library avoids the CLI's production notification path entirely.
  const push = process.env.PUBLISH === "true";
  const { commit, notices, failures } = await publishSeasons(process.cwd(), storedKeys, sources, push);
  if (push && commit && notices.length) {
    output("notices", JSON.stringify(notices.map(n => ({ ...n, cup: Object.hasOwn(cupLayouts, n.code + ":" + n.year) }))));
  }
  const summary = [
    push ? "UAT import" : "UAT dry run",
    (storedKeys.length - failures.length) + "/" + storedKeys.length + " competitions validated",
    notices.length + " changed competitions",
    ...(commit ? ["Published " + commit] : []),
  ];
  if (failures.length) {
    const issue = "Import failed for " + failures.join(", ") + ". Check the feed and registry before correcting stored fixtures.";
    summary.push(issue);
    console.warn("::warning::" + issue);
  }
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join("\n\n") + "\n");
  if (failures.length === storedKeys.length) throw new Error("No competitions validated");
}

// Keep the tags aligned with announceSeason in UAT's src/lib/refreshRun.ts.
export function tagsFor({ code, year, scope, cup, sha }) {
  if (typeof code !== "string" || !/^[A-Z0-9]{2,6}$/.test(code) || year !== 2026 ||
      typeof cup !== "boolean" || !["update", "correction"].includes(scope) ||
      typeof sha !== "string" || !/^[a-f0-9]{64}$/.test(sha)) throw new Error("Invalid publication notice");
  if (cup) return ["cup:" + code];
  const tags = ["league:" + code, "league:" + code + "-outlook"];
  if (scope === "correction") tags.push("odds-archive:" + code, "match-settled:" + code);
  return tags;
}

async function visible({ code, year, sha }) {
  const response = await fetch(root + code + "/" + year + ".json", {
    redirect: "error", signal: AbortSignal.timeout(15000),
  });
  return response.ok && createHash("sha256").update(await response.text()).digest("hex") === sha;
}

export async function refresh(notices, env, wait = sleep) {
  if (!Array.isArray(notices) || notices.length > 48) throw new Error("Invalid publication list");
  notices.forEach(tagsFor);
  let pending = notices;
  for (let attempt = 0; pending.length && attempt < 8; attempt++) {
    if (attempt) await wait(60000);
    const ready = await Promise.all(pending.map(n => visible(n).catch(() => false)));
    const tags = [...new Set(pending.filter((_, i) => ready[i]).flatMap(tagsFor))];
    pending = pending.filter((_, i) => !ready[i]);
    if (!tags.length) continue;
    await verifyPreview(env.UAT_SHA, env);
    for (let i = 0; i < tags.length; i += 16) {
      const batch = tags.slice(i, i + 16);
      await vercel("/v1/edge-cache/invalidate-by-tags", env, { target: "preview", tags: batch }, wait);
      console.log("Invalidated Preview tags", batch.join(", "));
    }
  }
  if (pending.length) throw new Error("Unconfirmed publications: " + pending.map(n => n.code).join(", "));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.GITHUB_REF !== "refs/heads/main") throw new Error("Expected main workflow");
  switch (process.argv[2]) {
    case "plan": await plan(); break;
    case "import": await runImport(); break;
    case "refresh": await refresh(JSON.parse(process.env.NOTICES), process.env); break;
    default: throw new Error("Unknown UAT workflow step");
  }
}
