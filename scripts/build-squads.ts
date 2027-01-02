// Run once from FootSimu, outside dev/build. Only the slim output is deployed.
import { globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { LEAGUES } from "../src/config/leagues.ts";
import { CUPS } from "../src/config/cups.ts";
import clubs from "../src/data/registry/clubs.json" with { type: "json" };
import { competitionIds } from "../src/data/registry/competitions.ts";
import { standard } from "../src/engine/clubEvolution.ts";
import { CLUB_TIERS } from "../src/engine/leagueStrength.ts";
import { buildCareerData } from "../src/lib/career/buildData.ts";
import { parseCareerData } from "../src/lib/career/data.ts";
import { clubById, clubIdsForSeason, competitionsForClub, registrySeason, type Club } from "../src/lib/clubRegistry.ts";
import { slugify } from "../src/lib/clubs.ts";
import { fitRatings, positions, type CountrySquads, type Player, type Position } from "../src/lib/squads.ts";
import { matchClub } from "./squadNames.ts";

interface SourceClub { id: number; country: string; name: string }
interface SourcePlayer {
  club_id: number; name: string; age: number; nationality: string; position: Position;
  attributes: Record<string, number>;
}

const fullBack = { tackling: 3, pace: 2, crossing: 2, marking: 2, stamina: 1 };
const wideMid = { crossing: 3, passing: 2, dribbling: 2, pace: 2, stamina: 1 };
const winger = { dribbling: 3, pace: 3, crossing: 2, finishing: 2 };
const weights: Record<Position, Record<string, number>> = {
  GK: { reflexes: 4, handling: 3, positioning: 2, jumping: 1 },
  CB: { marking: 3, tackling: 3, heading: 2, positioning: 1, strength: 1 },
  LB: fullBack, RB: fullBack,
  CDM: { tackling: 3, positioning: 2, passing: 2, marking: 2, stamina: 1 },
  CM: { passing: 3, vision: 3, stamina: 2, composure: 1, dribbling: 1 },
  LM: wideMid, RM: wideMid,
  CAM: { vision: 3, passing: 3, dribbling: 2, finishing: 1, composure: 1 },
  LW: winger, RW: winger,
  ST: { finishing: 4, positioning: 2, composure: 2, heading: 1, pace: 1 },
};

function score(player: SourcePlayer) {
  const entries = Object.entries(weights[player.position]);
  return entries.reduce((sum, [key, weight]) => sum + player.attributes[key]! * weight, 0)
    / entries.reduce((sum, [, weight]) => sum + weight, 0);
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

function snapshot(players: SourcePlayer[], q: number): Player[] {
  const ratings = fitRatings(players.map(score), q);
  const rows = players.map(({ name, age, nationality, position }, i): Player => {
    const region = regions.get(nationality);
    if (!region || !name || !Number.isInteger(age) || age < 1) throw new Error(`Invalid player: ${name}, ${age}, ${nationality}`);
    return [name, age, region, position, ratings[i]!];
  });
  return rows.sort((a, b) => positions.indexOf(a[3]) - positions.indexOf(b[3]) || b[4] - a[4]);
}

// Same opening Q and overrides used to seed My World, without temporary form.
const career = parseCareerData(buildCareerData(), "snapshot");
const qualities = new Map([...career.club.values()].map(c => [c.canonical ?? c.id, c.q]));
const fallbacks = new Map<string, string[]>();
function quality(club: Club) {
  const q = qualities.get(club.id) ?? club.careerQuality;
  if (q !== undefined) return q;
  // No domestic Q for cup-only entrants. Use FootSimu's own outsider tiers.
  const entries = competitionsForClub(club.id, registrySeason);
  const continental = LEAGUES.find(l => l.continental && entries.includes(competitionIds[l.code]));
  const cup = CUPS.find(c => c.country === club.country);
  const domestic = LEAGUES.find(l => l.country === club.country && CLUB_TIERS[l.code]);
  const tier = continental?.continental?.outsiderTier ?? cup?.outsiderTier ?? (domestic && CLUB_TIERS[domestic.code]?.tier);
  if (tier === undefined) throw new Error("Missing tier for " + club.name);
  const key = `${continental?.name ?? cup?.name ?? domestic!.name} (Q ${Math.round(standard(tier))})`;
  if (!fallbacks.has(key)) fallbacks.set(key, []);
  fallbacks.get(key)!.push(club.name);
  return standard(tier);
}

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
    if (!club || !squad.length) continue;
    if (covered.has(club.id)) throw new Error("Multiple squads for " + club.name);
    covered.add(club.id);
    if (dir.split(sep).at(-1) === "rest_of_europe") rest++;
    const country = slugify(club.country);
    if (!countries.has(country)) countries.set(country, {});
    countries.get(country)![club.id] = snapshot(squad, quality(club));
    imported += squad.length;
  }
  if (groups.size) throw new Error(`Unknown club IDs in ${dir}: ${[...groups.keys()]}`);
}

const output = "public/squads/v1";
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
  "", "Run `node scripts/build-squads.ts <path-to-11Names/src-tauri/data>` from FootSimu. This is an offline import. Bump the static folder version and client URL when replacing immutable files.",
  "", "Each country file maps FootSimu registry club IDs to rows of name, age, nationality, position and OVR. Nationalities use ISO regions plus ENG, SCO, WAL, NIR and BES. Integer ratings average to the displayed opening Career quality. My World uses the current season’s club rating and counts completed seasons for age.",
  "", "## Coverage by competition", "", "| Competition | Code | Season | Squads | Clubs without squads |", "|---|---|---|---|---|", ...coverage,
  "", "## Clubs outside the Career quality list", "", "These use the continental outsider tier, then the domestic cup outsider tier, then the domestic league standard where no cup exists. All are display estimates.",
  "", ...[...fallbacks].map(([key, names]) => "- " + key + " — " + names.join(", ")),
  "", "## Unmatched 11Names clubs (" + (unmatched.length + unmatchedEmpty.length) + ")", "", "IDs below are from 11Names.",
  "", "### With players (" + unmatched.length + ")", "", ...unmatched.map(x => "- " + x),
  "", "### Without players (" + unmatchedEmpty.length + ")", "", ...unmatchedEmpty.map(x => "- " + x),
  "", "## Matched 11Names clubs with no players (" + empty.length + ")", "", ...empty.map(x => "- " + x), "",
].join("\n");
writeFileSync("docs/squads.md", report);
console.log(summary, "Without squads:", gaps.join(", "), "See docs/squads.md for unmatched clubs.");
