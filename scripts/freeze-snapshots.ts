// Refreshes the snapshot drift check's frozen fixtures (src/data/drift/<CODE>.json,
// src/lib/driftFixtures.ts) from the configured season store:
//
//   npm run snapshots:freeze                 every league with a snapshot file
//   npm run snapshots:freeze -- PL ELC       only these
//   npm run snapshots:freeze -- --dry-run    print what would change, write nothing
//
// For each league: its data now, and its current season's latest stored snapshot's round, moment, seed,
// iterations and model, then the snapshot today's engine makes of that input (which can differ from the
// stored one: the results have changed since, or the code has). Writes a league's file only when its input or
// expected snapshot changed (not for a new frozenAt alone). A league whose data can't be loaded, with no
// snapshot of its current season, or whose latest snapshot is of a model the engine can't retake keeps its
// fixture as it is. Run monthly by .github/workflows/snapshot-fixtures.yml, which opens one pull request with
// every change; by hand after a change meant to alter the snapshots (a SIM_VERSION bump).

import { hasCanonicalIds } from "../src/lib/canonicalIds.ts";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getLeagueByCode } from "../src/config/leagues.ts";
import { DRIFT_DIR, fixtureChanged, formatFixture, freezeFixture, type DriftFixture } from "../src/lib/driftFixtures.ts";
import { getLeagueData } from "../src/lib/leagueData.ts";
import { snapshotModel, type LeagueSnapshots } from "../src/lib/snapshots.ts";

if (process.env.FOOTSIMU_SAMPLE_DATA === "1") throw new Error("the fixtures freeze real data: unset FOOTSIMU_SAMPLE_DATA");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SNAPSHOTS = join(ROOT, "src/data/snapshots");
const FIXTURES = join(ROOT, DRIFT_DIR);
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const only = args.filter((a) => !a.startsWith("--"));

const codes = (await readdir(SNAPSHOTS))
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.replace(/\.json$/, ""))
  .filter((code) => !only.length || only.includes(code))
  .sort();

const read = async <T>(path: string): Promise<T | undefined> => {
  try {
    return JSON.parse(await readFile(path, "utf8")) as T;
  } catch {
    return undefined;
  }
};

await mkdir(FIXTURES, { recursive: true });
const changed: string[] = [];
const kept: string[] = [];
for (const code of codes) {
  const league = getLeagueByCode(code);
  const file = await read<LeagueSnapshots>(join(SNAPSHOTS, `${code}.json`));
  const data = league && (await getLeagueData(league).catch(() => undefined));
  if (!league || !file || !data || data.source !== "live" || !hasCanonicalIds(data)) {
    console.log(`${code}: kept (no canonical season now)`);
    kept.push(code);
    continue;
  }
  const snapshots = file.seasons[data.seasonKey]?.snapshots ?? [];
  const latest = [...snapshots].sort((a, b) => a.round - b.round).at(-1);
  if (!latest) {
    console.log(`${code}: kept (no snapshot of ${data.season} yet)`);
    kept.push(code);
    continue;
  }
  // The stored snapshot's own moment (a minute after its round's last kick-off), as the live check takes it.
  const lastKickoff = new Date(Date.parse(latest.asOf) - 60_000).toISOString();
  const fixture = freezeFixture(code, data, { round: latest.round, lastKickoff, takenAt: latest.takenAt, iterations: latest.iterations, model: snapshotModel(latest) });
  if (!fixture) {
    console.log(`${code}: kept (round ${latest.round} can't be taken with today's engine)`);
    kept.push(code);
    continue;
  }
  const path = join(FIXTURES, `${code}.json`);
  if (!fixtureChanged(await read<DriftFixture>(path), fixture)) {
    console.log(`${code} ${data.season} round ${latest.round}: unchanged`);
    continue;
  }
  changed.push(code);
  console.log(`${code} ${data.season} round ${latest.round}: ${dryRun ? "would change" : "refreshed"}`);
  if (!dryRun) await writeFile(path, formatFixture(fixture));
}
console.log(`\n${changed.length ? `${dryRun ? "Would refresh" : "Refreshed"} ${changed.join(", ")}` : "No fixture changed"}${kept.length ? `; kept as they were: ${kept.join(", ")}` : ""}.`);
