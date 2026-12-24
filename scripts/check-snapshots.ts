// Snapshot drift check: does today's code still make the same odds snapshots
// from the same input?
//
//   npm run snapshots:check                    the frozen fixtures (src/data/drift): no network. CI runs this.
//   npm run snapshots:check -- PL ELC          only these
//   npm run snapshots:check:live               the stored snapshots against the configured season store
//   npm run snapshots:check:live -- PL ELC     only these
//
// Frozen (the default): each league's fixture (src/lib/driftFixtures.ts: its
// data at capture, a round, its moment, the run's seed, iterations and
// model, and the snapshot the engine made of it) is replayed and every club's
// figures compared: its table row, its chance of each place, its expected place
// and points, and its projected place. Snapshots are rounded to 4 decimals from
// a seeded run, so the same code gives exactly the same numbers
// (DRIFT_EPSILON = 0). A drift means the code changed what the snapshots are
// made of (the engine, the outlook, a league's config, the priors): bump
// SIM_VERSION when the model changed on purpose, and refresh the fixtures with
// `npm run snapshots:freeze` (scripts/freeze-snapshots.ts). An importer correcting a
// result or moving a game can't make it fail: the input is frozen. The fixtures
// are refreshed from stored results monthly, in one pull request
// (.github/workflows/snapshot-fixtures.yml).
//
// Live (--live): takes every league's latest stored snapshot of its current
// season again from the current season store (the same moment, iterations and model, see
// REPRODUCIBLE_MODELS in src/lib/snapshots.ts). It also moves when a correction changes
// a result or a game still to play: a diagnosis, not a gate. A league whose
// stored history should follow the live data is retaken with
// `npm run snapshots -- <CODE> --rebuild`. A league whose data can't be loaded
// from the store, with no snapshot of its current season, or whose latest snapshot is
// of a model today's engine can't retake, is skipped (and reported), not failed.

import { hasCanonicalIds } from "../src/lib/canonicalIds.ts";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getLeagueByCode } from "../src/config/leagues.ts";
import { DRIFT_DIR, replayFixture, type DriftFixture } from "../src/lib/driftFixtures.ts";
import { getLeagueData } from "../src/lib/leagueData.ts";
import { REPRODUCIBLE_MODELS, snapshotAfter, snapshotDrift, snapshotModel, type LeagueSnapshots } from "../src/lib/snapshots.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, "src/data/snapshots");
const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const live = process.argv.includes("--live");
const listed = async (dir: string) =>
  (await readdir(dir))
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""))
    .filter((code) => !only.length || only.includes(code))
    .sort();

if (!live) {
  // The frozen fixtures: no network, no feed, the same input every time.
  const codes = await listed(join(ROOT, DRIFT_DIR));
  if (!codes.length) throw new Error(`no fixtures in ${DRIFT_DIR}${only.length ? ` for ${only.join(", ")}` : ""}: run \`npm run snapshots:freeze\``);
  const drifted: string[] = [];
  for (const code of codes) {
    const fixture = JSON.parse(await readFile(join(ROOT, DRIFT_DIR, `${code}.json`), "utf8")) as DriftFixture;
    const drift = replayFixture(fixture);
    const label = `${code} ${fixture.input.season} round ${fixture.round} (model ${fixture.model}, frozen ${fixture.frozenAt.slice(0, 10)})`;
    if (!drift.length) {
      console.log(`${label}: reproduced`);
      continue;
    }
    drifted.push(code);
    const names = new Map(fixture.input.teams.map((t) => [String(t.id), t.shortName ?? t.name]));
    const largest = Math.max(0, ...drift.map((d) => (d.stored !== undefined && d.again !== undefined ? Math.abs(d.stored - d.again) : 0)));
    console.log(`${label}: DRIFT in ${drift.length} figure(s), largest ${largest.toFixed(4)}`);
    for (const d of drift.slice(0, 8)) console.log(`  ${names.get(d.teamId) ?? d.teamId} ${d.field}: ${d.stored ?? "–"} expected, ${d.again ?? "–"} now`);
    if (drift.length > 8) console.log(`  … and ${drift.length - 8} more`);
  }
  // A league with stored snapshots but no fixture yet (a new league): reported, the monthly refresh adds it.
  const missing = (await listed(DIR)).filter((code) => !codes.includes(code));
  if (missing.length) console.log(`\nNo fixture yet for ${missing.join(", ")}: \`npm run snapshots:freeze -- ${missing.join(" ")}\` (the monthly refresh adds it).`);
  console.log(
    `\n${codes.length} frozen fixture(s) replayed${drifted.length ? `; drift in ${drifted.join(", ")}: the code changes their snapshots (bump SIM_VERSION if the model changed on purpose, then \`npm run snapshots:freeze\`)` : ", no drift"}`,
  );
  process.exit(drifted.length ? 1 : 0);
}

if (process.env.FOOTSIMU_SAMPLE_DATA === "1") throw new Error("the live drift check needs real data: unset FOOTSIMU_SAMPLE_DATA");

const codes = await listed(DIR);

let checked = 0;
let skipped = 0;
const drifted: string[] = [];
for (const code of codes) {
  const league = getLeagueByCode(code);
  if (!league) {
    console.log(`${code}: skipped (no such league)`);
    skipped++;
    continue;
  }
  const file = JSON.parse(await readFile(join(DIR, `${code}.json`), "utf8")) as LeagueSnapshots;
  const data = await getLeagueData(league).catch(() => undefined);
  // Only compare seasons with the published fixture IDs and rounds.
  if (!data || data.source !== "live" || !hasCanonicalIds(data)) {
    console.log(`${code}: skipped (no canonical season now)`);
    skipped++;
    continue;
  }
  const snapshots = file.seasons[data.seasonKey]?.snapshots ?? [];
  const latest = [...snapshots].sort((a, b) => a.round - b.round).at(-1);
  if (!latest) {
    console.log(`${code}: skipped (no snapshot of ${data.season} yet)`);
    skipped++;
    continue;
  }
  const model = snapshotModel(latest);
  if (!REPRODUCIBLE_MODELS[model]) {
    console.log(`${code}: skipped (round ${latest.round} is model ${model}, which today's engine can't retake)`);
    skipped++;
    continue;
  }
  const again = snapshotAfter(league, data, latest.round, new Date(Date.parse(latest.asOf) - 60_000).toISOString(), new Date(latest.takenAt), latest.iterations, model);
  checked++;
  const drift = again ? snapshotDrift(latest, again) : [{ teamId: "-", field: "snapshot" }];
  if (!drift.length) {
    console.log(`${code} ${data.season} round ${latest.round} (model ${model}): reproduced`);
    continue;
  }
  drifted.push(code);
  const names = new Map(data.teams.map((t) => [String(t.id), t.shortName ?? t.name]));
  const largest = Math.max(0, ...drift.map((d) => (d.stored !== undefined && d.again !== undefined ? Math.abs(d.stored - d.again) : 0)));
  console.log(`${code} ${data.season} round ${latest.round} (model ${model}): DRIFT in ${drift.length} figure(s), largest ${largest.toFixed(4)}`);
  for (const d of drift.slice(0, 8)) console.log(`  ${names.get(d.teamId) ?? d.teamId} ${d.field}: ${d.stored ?? "–"} stored, ${d.again ?? "–"} now`);
  if (drift.length > 8) console.log(`  … and ${drift.length - 8} more`);
}

console.log(`\n${checked} league(s) checked, ${skipped} skipped${drifted.length ? `; drift in ${drifted.join(", ")}: retake with \`npm run snapshots -- <CODE> --rebuild\`` : ", no drift"}`);
if (drifted.length) process.exit(1);
