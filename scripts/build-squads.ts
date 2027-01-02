// Run once from FootSimu, outside dev/build. Only the slim output is deployed.
import { globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { LEAGUES } from "../src/config/leagues.ts";
import clubs from "../src/data/registry/clubs.json" with { type: "json" };
import { competitionIds } from "../src/data/registry/competitions.ts";
import { clubById, clubIdsForSeason, registrySeason } from "../src/lib/clubRegistry.ts";
import { slugify } from "../src/lib/clubs.ts";
import { positions, SQUAD_PATH, type CountrySquads, type Player, type Position } from "../src/lib/squads.ts";
import { matchClub } from "./squadNames.ts";

interface SourceClub { id: number; country: string; name: string }
interface SourcePlayer {
  unique_id: string; club_id: number; name: string; age: number; nationality: string; position: Position;
}

// 11Names writes one player per line. Only the outer columns are needed,
// so names and club labels may contain commas and never affect the join.
function readRatings(path: string) {
  const [header, ...lines] = readFileSync(path, "utf8").replace(/^\uFEFF/, "").trimEnd().split(/\r?\n/);
  if (header !== "unique_id,name,club,ovr") throw new Error("Unexpected 11Names CSV columns: " + header);
  const ratings = new Map<string, number>();
  for (const line of lines) {
    const id = line.slice(0, line.indexOf(",")).trim();
    const ovr = Number(line.slice(line.lastIndexOf(",") + 1));
    if (!id || !Number.isInteger(ovr) || ovr < 1 || ovr > 99) throw new Error("Invalid 11Names CSV row: " + line);
    if (ratings.has(id)) throw new Error("Duplicate CSV unique_id: " + id);
    ratings.set(id, ovr);
  }
  return ratings;
}

// ISO regions let the browser translate nationalities. Keep the four home
// nations and Bonaire distinct where the two-letter code would lose detail.
const regions = new Map<string, string>();
const names = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
for (const a of letters) for (const b of letters) {
  // DisplayNames also accepts obsolete codes (FX also names France).
  const code = a + b;
  if (new Intl.Locale("en-" + code).region !== code) continue;
  const name = names.of(code);
  if (name) regions.set(name.replaceAll("&", "and").replace("St. ", "Saint "), code);
}
for (const [name, code] of Object.entries({
  "Ivory Coast": "CI", Palestine: "PS", "DR Congo": "CD", Congo: "CG", Turkey: "TR", "Czech Republic": "CZ",
  England: "ENG", Scotland: "SCO", Wales: "WAL", "Northern Ireland": "NIR", Bonaire: "BES",
})) regions.set(name, code);

function snapshot(players: SourcePlayer[]): Player[] {
  const rows = players.map(({ name, age, nationality, position, unique_id }): Player => {
    const region = regions.get(nationality);
    if (!region || !name || !Number.isInteger(age) || age < 1) throw new Error(`Invalid player: ${name}, ${age}, ${nationality}`);
    return [name, age, region, position, ratings.get(unique_id)!];
  });
  return rows.sort((a, b) => positions.indexOf(a[3]) - positions.indexOf(b[3]) || b[4] - a[4]);
}

const ratings = readRatings(process.argv[3] ?? "/workspace/bm-player-export/11names-players-ovr.csv");
const missing: string[] = [];
let checked = 0;
const input = resolve(process.argv[2] ?? "../FootballGameGit/src-tauri/data");
const files = globSync("*/*/clubs.json", { cwd: input }).sort();
if (!files.length) throw new Error("Pass the path to 11Names src-tauri/data");
const countries = new Map<string, CountrySquads>();
const covered = new Set<number>();
const unmatched: string[] = [];
const unmatchedEmpty: string[] = [];
const empty: string[] = [];
let imported = 0;
let rest = 0;
for (const file of files) {
  const dir = dirname(file);
  const read = (name: string) => JSON.parse(readFileSync(join(input, dir, name + ".json"), "utf8"));
  const source: SourceClub[] = read("clubs").clubs;
  const players: SourcePlayer[] = read("players").players;
  const groups = Map.groupBy(players, p => p.club_id);
  for (const c of source) {
    const squad = groups.get(c.id) ?? [];
    groups.delete(c.id);
    const club = matchClub(c, clubs);
    const label = `${c.name} (${c.country}, #${c.id})`;
    if (!club && squad.length) unmatched.push(label);
    if (!squad.length) (club ? empty : unmatchedEmpty).push(label);
    checked += squad.length;
    const absent = squad.filter(p => !ratings.has(p.unique_id));
    for (const p of absent) missing.push(`${p.name} — ${label} — ${p.unique_id}`);
    if (!club || !squad.length || absent.length) continue;
    if (covered.has(club.id)) throw new Error("Multiple squads for " + club.name);
    covered.add(club.id);
    if (dir.split(sep).at(-1) === "rest_of_europe") rest++;
    const country = slugify(club.country);
    if (!countries.has(country)) countries.set(country, {});
    countries.get(country)![club.id] = snapshot(squad);
    imported += squad.length;
  }
  if (groups.size) throw new Error(`Unknown club IDs in ${dir}: ${[...groups.keys()]}`);
}

// Never publish partial squads or silently invent a rating.
if (missing.length) throw new Error(`Missing from 11Names CSV (${missing.length}):\n${missing.join("\n")}`);
const output = "public" + SQUAD_PATH;
mkdirSync(output, { recursive: true });
const index: Record<string, number[]> = {};
for (const [country, squads] of [...countries].sort(([a], [b]) => a.localeCompare(b))) {
  writeFileSync(join(output, country + ".json"), JSON.stringify(squads) + "\n");
  index[country] = Object.keys(squads).map(Number);
}
writeFileSync("src/data/squadIndex.json", JSON.stringify(index) + "\n");

const summary = `${imported} players across ${covered.size} clubs in ${countries.size} countries, including ${rest} squads from rest_of_europe.`;
const gaps: string[] = [];
const coverage = LEAGUES.map(l => {
  const year = l.estadual ? 2027 : registrySeason;
  const ids = clubIdsForSeason(competitionIds[l.code], year);
  const missing = ids.filter(id => !covered.has(id));
  if (missing.length === ids.length) gaps.push(l.name);
  return `| ${l.name} | ${l.code} | ${year} | ${ids.length - missing.length}/${ids.length} | ${missing.map(id => clubById(id)!.name).join(", ")} |`;
});
const report = [
  "# FootSimu squad snapshot", "", summary, "", "Leagues without squads — " + gaps.join(", ") + ".",
  "", `Matched all ${checked} source players by unique_id across all clubs. Missing from the 11Names CSV: ${missing.length}.`,
  "", "Run `node scripts/build-squads.ts <path-to-11Names/src-tauri/data> <path-to-11names-players-ovr.csv>` from FootSimu. This is an offline import. Bump SQUAD_PATH when replacing immutable files.",
  "", "Each country file maps FootSimu registry club IDs to rows of name, age, nationality, position and OVR. Nationalities use ISO regions plus ENG, SCO, WAL, NIR and BES. The snapshot preserves the exported OVR. My World adds the change in displayed club quality since the first recorded opening, within 1–99, and counts completed seasons for age. Players never affect club strength.",
  "", "## Coverage by competition", "", "| Competition | Code | Season | Squads | Clubs without squads |", "|---|---|---|---|---|", ...coverage,
  "", "## Unmatched 11Names clubs (" + (unmatched.length + unmatchedEmpty.length) + ")", "", "IDs below are from 11Names.",
  "", "### With players (" + unmatched.length + ")", "", ...unmatched.map(x => "- " + x),
  "", "### Without players (" + unmatchedEmpty.length + ")", "", ...unmatchedEmpty.map(x => "- " + x),
  "", "## Matched 11Names clubs with no players (" + empty.length + ")", "", ...empty.map(x => "- " + x), "",
].join("\n");
writeFileSync("docs/squads.md", report);
console.log(summary, "Missing from CSV:", missing.length, "Without squads:", gaps.join(", "), "See docs/squads.md for unmatched clubs.");
