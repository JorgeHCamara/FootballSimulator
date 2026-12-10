import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { LEAGUES, type LeagueConfig } from "../config/leagues.ts";
import { TEAM_OVERRIDES } from "../config/teamOverrides.ts";
import type { Team } from "../engine/types.ts";
import { hasClubPages, slugify, withClubPages } from "./clubs.ts";
import { firstPartyData } from "./firstParty.ts";
import { sampleTeams } from "./sampleTeams.ts";
import { foldText } from "./competitionSearch.ts";

/*
 * The header search's club index (src/components/SiteSearchDialog.tsx), built once per build by
 * scripts/build-search-index.ts into public/search/clubs.<hash>.txt: a static file the CDN keeps for a year, fetched
 * only when a visitor first opens the search. Never in a page's HTML or RSC data, and no route or function: the search
 * runs in the browser (src/lib/siteSearch.ts). The competitions aren't in it: the header already has their config.
 *
 * Every club with a page, from the repository's own copies of the leagues, so the build calls no feed:
 * - the leagues the odds snapshots follow: src/data/drift/<code>.json (the clubs the club pages were built from, taken
 *   with each round's snapshot: input.teams);
 * - the first-party leagues (Série C, Primera B): their committed season (src/lib/firstParty.ts);
 * - a sample build (FOOTSIMU_SAMPLE_DATA=1): the sample leagues' clubs, as its pages have them.
 * Each club's page is the one withClubPages gives it (the club pages' own slugs). Continental competitions have no club
 * pages: their clubs are found under their domestic league. A league with no committed copy is left out.
 */

const DRIFT_DIR = join(dirname(fileURLToPath(import.meta.url)), "../data/drift");

/** The clubs of a league as its club pages have them (slug and page), or none when the repository has no copy. */
export function leagueClubs(league: LeagueConfig, sample: boolean): Team[] {
  if (!hasClubPages(league)) return [];
  let teams: readonly Team[] | undefined;
  if (league.firstParty) teams = firstPartyData(league).teams;
  else if (sample) teams = sampleTeams(league);
  else {
    const file = join(DRIFT_DIR, `${league.code}.json`);
    if (existsSync(file)) teams = (JSON.parse(readFileSync(file, "utf8")) as { input: { teams: Team[] } }).input.teams;
  }
  return teams ? withClubPages(league, teams.map(({ id, name, shortName, tla, crest }) => ({ id, name, shortName, tla, crest }))) : [];
}

/** ESPN's crest of a club ("https://a.espncdn.com/i/teamlogos/soccer/500/359.png"): its number, the rest is rebuilt. */
const ESPN_SOCCER_CREST = /^https:\/\/a\.espncdn\.com\/i\/teamlogos\/soccer\/500\/(\d+)\.png$/;

/** A name's folded words ("Atlético-MG" → atletico, mg). */
const wordsOf = (text: string) => foldText(text).split(/[\s\-.()']+/).filter(Boolean);

/** Words of the overrides' source names that say what a club is, not which ("Real Club Deportivo…"): not aliases. */
const GENERIC = new Set(["club", "clube", "deportivo", "futbol", "football", "calcio", "real", "sport", "sporting", "atletico", "athletic", "united", "city"]);

/**
 * The words the overrides' source names add to a club (src/config/teamOverrides.ts: "SE Palmeiras" → "SE Palmeiras"'s
 * words), matched by the club's shown name: only words of four letters or more its own names don't have ("Paulista",
 * not "FC").
 */
function aliasWords(team: Team, league: LeagueConfig): string {
  const own = wordsOf(`${team.name} ${team.shortName} ${team.tla}`);
  const words = new Set<string>();
  for (const o of TEAM_OVERRIDES) {
    if (typeof o.match !== "string" || (o.league && o.league !== league.code) || o.name !== team.name) continue;
    for (const w of wordsOf(o.match)) if (w.length >= 4 && !GENERIC.has(w) && !own.some((o) => o.includes(w))) words.add(w);
  }
  return [...words].join(" ");
}

/**
 * A club's line: name|short name|code|slug|crest|aliases, trailing empty fields left out. The short name only when it
 * finds what the name doesn't ("Wolves"; not "Coventry" for Coventry City, as matching is by part of a word), the slug
 * only when it isn't slugify(name)'s (a clash's "nacional-2154"), the crest as ESPN's number or the site's own file.
 */
export function clubLine(team: Team, league: LeagueConfig): string {
  const nameWords = wordsOf(team.name);
  const short = wordsOf(team.shortName).every((w) => nameWords.some((n) => n.includes(w))) ? "" : team.shortName;
  const espn = team.crest ? ESPN_SOCCER_CREST.exec(team.crest)?.[1] : undefined;
  const fields = [team.name, short, team.tla, team.slug === slugify(team.name) ? "" : team.slug!, espn ?? team.crest ?? "", aliasWords(team, league)];
  for (const field of fields) if (/[|\n#]/.test(field)) throw new Error(`${league.code}: "${field}" can't be in the search index`);
  return fields.join("|").replace(/\|+$/, "");
}

/**
 * The index: a "#slug" line per league, then its clubs' lines (clubLine). Every club with a page once (a club in two
 * leagues' copies: the first league, top divisions first).
 */
export function buildSearchIndex({ sample = process.env.FOOTSIMU_SAMPLE_DATA === "1" }: { sample?: boolean } = {}): string {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const league of LEAGUES) {
    // Sample clubs are numbered within their league; real ones carry ESPN's id, the same in every league.
    const teams = leagueClubs(league, sample).filter((team) => {
      const key = sample ? `${league.code}:${team.id}` : String(team.id);
      return !seen.has(key) && seen.add(key);
    });
    if (teams.length) lines.push(`#${league.slug}`, ...teams.map((team) => clubLine(team, league)));
  }
  return lines.join("\n");
}

/** The index file's name, versioned by its contents (so the CDN and browsers keep it for a year). */
export const searchIndexName = (body: string) => `clubs.${createHash("sha256").update(body).digest("hex").slice(0, 10)}.txt`;
