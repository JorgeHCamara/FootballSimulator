import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { CUPS } from "../../src/config/cups.ts";
import { getLeagueByCode } from "../../src/config/leagues.ts";
import { isCup, unpackSeason, selectedSeasons, isStoredKey, storedKeys, stateKeys, SEASON_BRANCH_URL, seasonPath } from "../../src/lib/seasonFiles.ts";
import { parseStoredCup } from "../../src/lib/storedCup.ts";
import { parseStoredSeason } from "../../src/lib/storedSeason.ts";
import { dataBranch } from "./dataBranch.ts";
import { pingIndexNow } from "../../src/lib/indexNow.ts";
import { espnImporter, footballDataImporter, type Importer } from "./importers.ts";
import { federationImporter, federationUrls } from "./federations.ts";
import { updateSeason } from "./update.ts";

const digest = (text: string) => createHash("sha256").update(text).digest("hex");
type Notice = { code: string; year: number; sha: string; scope: "update" | "correction" };

export async function publishSeasons(cwd: string, keys: string[], importers: Importer[], push: boolean, now = Date.now(), bootstrap = false) {
  if (!keys.length || !keys.every(isStoredKey)) throw new Error("Choose reviewed seasons: " + storedKeys.join(","));
  const branch = dataBranch(cwd);
  const notices: Notice[] = [];
  const failures: string[] = [];
  for (const key of new Set(keys)) {
    const [code, start] = key.split(":");
    const league = getLeagueByCode(code!) ?? CUPS.find(cup => cup.code === code);
    if (!league) throw new Error("Unknown competition " + code);
    const year = Number(start);
    try {
      const previous = branch.read(league.code, year);
      // UAT may initialise the store, never update an existing publication.
      // Existing deployments may initialise only the newly reviewed 2027 states.
      if (bootstrap && branch.exists && (previous || !stateKeys.includes(key))) {
        if (!previous) throw new Error("Missing published season " + key);
        const { season, overrides } = unpackSeason(previous);
        if (isCup(league)) parseStoredCup(league, year, season, overrides);
        else parseStoredSeason(league, year, season, overrides);
        continue;
      }
      const directory = cwd + "/src/data/";
      const seed = {
        season: JSON.parse(await readFile(directory + "seasons/" + key.replace(":", "/") + ".json", "utf8")),
        overrides: JSON.parse(await readFile(directory + "overrides/" + code + ".json", "utf8")),
      };
      // Both the temporary UAT bridge and the permanent workflow use this dispatch.
      const sources = Object.hasOwn(federationUrls, league.code) ? [federationImporter] : importers;
      const result = await updateSeason(league, year, seed, previous, sources,
        now, message => console.warn(key + " " + message));
      if (result.failed) failures.push(key);
      console.log(key, result.changed ? "validated changes" : "unchanged");
      if (!result.changed) continue;
      branch.stage(league.code, year, result.text);
      // Static Estaduais read the publication in the browser. No Vercel invalidation or IndexNow ping.
      if (result.scope && !stateKeys.includes(key) && !(process.env.UAT_SHA && year !== 2026)) notices.push({ code: league.code, year, sha: digest(result.text), scope: result.scope });
    } catch (error) {
      failures.push(key);
      console.error(key + " publication blocked:", error);
    }
  }
  // Never expose an incomplete first publication. Once initialised, an
  // outage in one competition should not hold up the other competitions.
  const commit = push && (branch.exists || !failures.length) ? branch.push() : undefined;
  if (commit) console.log("Published to season-data", commit);
  return { commit, notices, failures };
}

// Poll GitHub first so CDN propagation doesn't cost a Vercel invocation per
// attempt. The authenticated route independently verifies the same digest.
export async function notify(notice: Notice, site: string, token: string, fetcher: typeof fetch = fetch) {
  const { code, year, sha, scope } = notice;
  const url = new URL("/api/revalidate/leagues", site);
  if (url.protocol !== "https:") throw new Error("Expected HTTPS site");
  url.searchParams.set("publish", ["season", code, year, sha, scope].join(":"));
  const raw = await fetcher(SEASON_BRANCH_URL + "/" + seasonPath(code, year), { signal: AbortSignal.timeout(15000) });
  if (!raw.ok || digest(await raw.text()) !== sha) return false;
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(60000), redirect: "error", headers: { Authorization: "Bearer " + token },
  });
  if (!response.ok) return false;
  const result = await response.json();
  return result.state === "published" && result.digest === sha && result.code === code && result.year === year;
}

async function main() {
  const bootstrap = process.argv.includes("--bootstrap");
  const push = bootstrap || process.argv.includes("--publish");
  const keys = bootstrap ? storedKeys : selectedSeasons(process.env.FOOTSIMU_STORED_SEASONS ?? (push ? "" : "all:2026,estaduais:2027"));
  const importers = [espnImporter];
  if (process.env.FOOTBALL_DATA_API_KEY) importers.push(footballDataImporter(process.env.FOOTBALL_DATA_API_KEY));
  const { commit, notices, failures } = await publishSeasons(process.cwd(), keys, importers, push, Date.now(), bootstrap);
  if (failures.length) {
    console.error("Check failed sources for " + failures.join(", "));
    process.exitCode = 1;
  }
  if (bootstrap || !commit || !notices.length) return;
  const token = process.env.REVALIDATE_TOKEN;
  if (!token) {
    console.warn("No revalidation token. Stored pages will follow their cache lifetime.");
    return;
  }
  const site = process.env.SITE_URL || "https://footsimu.com";
  let pending = notices;
  const confirmedCodes: string[] = [];
  for (let attempt = 0; pending.length && attempt < 8; attempt++) {
    if (attempt) await sleep(60000);
    const retry: Notice[] = [];
    for (const notice of pending) {
      const confirmed = await notify(notice, site, token).catch(() => false);
      if (!confirmed) retry.push(notice);
      else {
        console.log(notice.code + " cache revalidation confirmed");
        confirmedCodes.push(notice.code);
      }
    }
    pending = retry;
  }
  // Production IndexNow ping: GitHub-hosted, never a Vercel function, never fails the publication.
  if (confirmedCodes.length) await pingIndexNow({ site, leagueCodes: confirmedCodes });
  if (pending.length) throw new Error("Unconfirmed publications: " + JSON.stringify(pending));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
