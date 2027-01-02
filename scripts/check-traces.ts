/**
 * After `npm run build`: checks the built functions' file traces (.next/server/app/**\/*.nft.json)
 * against src/config/fileTracing.ts. Every listed entry must carry each group of files it reads
 * (Past Winners' history, the club honours' cup and continental titles, the odds snapshots, the stored xG, the cards' fonts), and no
 * entry may carry a group it doesn't read, or any of the site's own crests (public/crests): what
 * ships in each function is what it uses.
 *
 *   npm run build && npm run traces:check
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import badgeIds from "../src/data/registry/badges.json" with { type: "json" };
import { ROUTE_FILES, TRACED_FILES, type TracedGroup } from "../src/config/fileTracing.ts";

const root = resolve(import.meta.dirname, "..");
const app = join(root, ".next/server/app");
const GROUP_DIRS: Record<TracedGroup, RegExp> = {
  squads: /\/public\/career\/career\.[a-f0-9]+\.txt$/,
  leagueTables: /\/src\/data\/history\.json$/,
  history: /\/src\/data\/history\//,
  honours: /\/src\/data\/honours\//,
  snapshots: /\/src\/data\/snapshots\//,
  xg: /\/src\/data\/xg\//,
  cards: /\/src\/assets\/fonts\//,
  fanBadges: /\/public\/fan-badges\//,
  fanArt: /\/src\/assets\/fan-stand\.webp$/,
  fanLeader: /\/src\/assets\/fan-leader\.webp$/,
  homeArt: /\/public\/volley\.webp$/,
  careerArt: /\/public\/career-cover\.webp$/,
  worldArt: /\/public\/mode-world\.webp$/,
  matchArt: /\/src\/assets\/match-terraces\.webp$/,
  brazilArt: /\/public\/battles\/brazil-legends\.webp$/,
  battleArt: /\/public\/battles\/clasico\.webp$/,
  matchupArt: /\/public\/battles\/(?:(?:germany|spain)-legends|terraces\/[^/]+)\.webp$/,
  unitedArt: /\/public\/battles\/united-(?:down|up)\.webp$/,
  barlow: /\/src\/assets\/type\/barlow-condensed-card\.woff$/,
};
/** In no function at all (NEVER_TRACED in src/config/fileTracing.ts): browser badges stay static. */
const NEVER = /\/public\/(?:crests|badges)\//;

const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : name.endsWith(".nft.json") ? [join(dir, name)] : []));

let failures = 0;
let total = 0;
const rows: string[] = [];
for (const trace of walk(app)) {
  const entry = "/" + trace.slice(app.length + 1).replaceAll("\\", "/").replace(/\.js\.nft\.json$/, "");
  const { files } = JSON.parse(readFileSync(trace, "utf8")) as { files: string[] };
  const paths = files.map((f) => resolve(dirname(trace), f).replaceAll("\\", "/"));
  let bytes = 0;
  for (const p of paths) {
    try {
      bytes += statSync(p).size;
    } catch {
      // A traced path that isn't on disk here (a platform file): not counted.
    }
  }
  total += bytes;
  const carried = (Object.keys(GROUP_DIRS) as TracedGroup[]).filter((g) => paths.some((p) => GROUP_DIRS[g].test(p)));
  const wanted = ROUTE_FILES[entry] ?? [];
  const missing = wanted.filter((g) => !carried.includes(g));
  const extra = carried.filter((g) => !wanted.includes(g));
  const crests = paths.filter((p) => NEVER.test(p)).length;
  const images = paths.filter(p => p.includes("/src/assets/card-badges/")).length;
  const expected = wanted.includes("cards") ? badgeIds.length : 0;
  if (images !== expected) console.error(entry, "card badges", images, "expected", expected);
  const failed = images !== expected || missing.length > 0 || extra.length > 0 || crests > 0;
  if (failed) failures++;
  rows.push(`${failed ? "FAIL" : "ok  "} ${entry.padEnd(62)} ${(bytes / 1048576).toFixed(1).padStart(6)} MB  ${carried.join(",") || "-"}${missing.length ? `  missing: ${missing.join(",")}` : ""}${extra.length ? `  extra: ${extra.join(",")}` : ""}${crests ? `  carries ${crests} of public/crests` : ""}`);
}
for (const entry of Object.keys(ROUTE_FILES)) {
  if (!walk(app).some((t) => t.replaceAll("\\", "/").endsWith(`${entry}.js.nft.json`))) {
    failures++;
    rows.push(`FAIL ${entry}: no such built entry`);
  }
}
console.log(rows.sort().join("\n"));
console.log(`\n${rows.length} entries, ${(total / 1048576).toFixed(0)} MB traced in all (each function's files counted once per function); files listed in ${Object.keys(TRACED_FILES).length} groups.`);
if (failures) {
  console.error(`${failures} entr${failures === 1 ? "y doesn't" : "ies don't"} carry exactly the files they read (src/config/fileTracing.ts).`);
  process.exit(1);
}
