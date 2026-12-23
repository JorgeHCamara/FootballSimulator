import { badgeId } from "./crestImage.ts";
import { createHash } from "node:crypto";
import { LEAGUES, type LeagueConfig } from "../config/leagues.ts";
import { TEAM_OVERRIDES } from "../config/teamOverrides.ts";
import type { Team } from "../engine/types.ts";
import { hasClubPages, slugify, withClubPages } from "./clubs.ts";
import { clubAliases, registeredSlug, registryId, rosterYear, rosterTeams } from "./clubRegistry.ts";
import { sampleTeams } from "./sampleTeams.ts";
import { foldText } from "./competitionSearch.ts";

/*
 * The header search's club index (src/components/SiteSearchDialog.tsx), built once per build by
 * scripts/build-search-index.ts into public/search/clubs.<hash>.txt: a static file the CDN keeps for a year, fetched
 * only when a visitor first opens the search. Never in a page's HTML or RSC data, and no route or function: the search
 * runs in the browser (src/lib/siteSearch.ts). The competitions aren't in it: the header already has their config.
 *
 * The real index uses the same ordered season memberships as Career.
 * Sample leagues intentionally reuse real IDs, so resolve them separately.
 */
export function leagueClubs(league: LeagueConfig, sample: boolean): Team[] {
  if (!hasClubPages(league)) return [];
  if (sample && !league.firstParty) return withClubPages(league, sampleTeams(league));
  return withClubPages(league, rosterTeams(league.code, rosterYear(league.code)),
    team => registeredSlug(league.code, registryId(league.code, team.id)));
}

/** A name's folded words ("Atlético-MG" → atletico, mg). */
const wordsOf = (text: string) => foldText(text).split(/[\s\-.()']+/).filter(Boolean);

/** Words of the overrides' source names that say what a club is, not which ("Real Club Deportivo…"): not aliases. */
const GENERIC = new Set(["club", "clube", "deportivo", "futbol", "football", "calcio", "real", "sport", "sporting", "atletico", "athletic", "united", "city"]);

/**
 * The words the overrides' source names add to a club (src/config/teamOverrides.ts: "SE Palmeiras" → "SE Palmeiras"'s
 * words), matched by the club's shown name: only words of four letters or more its own names don't have ("Paulista",
 * not "FC").
 */
function aliasWords(team: Team, league: LeagueConfig, aliases: readonly string[]): string {
  const own = wordsOf(`${team.name} ${team.shortName} ${team.tla}`);
  const words = new Set<string>();
  const names = new Set(aliases);
  for (const o of TEAM_OVERRIDES) {
    if (typeof o.match !== "string" || (o.league && o.league !== league.code) || o.name !== team.name) continue;
    names.add(o.match);
  }
  for (const name of names) {
    for (const w of wordsOf(name)) if (w.length >= 4 && !GENERIC.has(w) && !own.some((o) => o.includes(w))) words.add(w);
  }
  return [...words].join(" ");
}

/**
 * A club's line: name|short name|code|slug|crest|aliases, trailing empty fields left out. The short name only when it
 * finds what the name doesn't ("Wolves"; not "Coventry" for Coventry City, as matching is by part of a word), the slug
 * only when it isn't slugify(name)'s (a clash's "nacional-2154"), the crest as a numeric badge ID.
 */
export function clubLine(team: Team, league: LeagueConfig, aliases: readonly string[] = []): string {
  const nameWords = wordsOf(team.name);
  const short = wordsOf(team.shortName).every((w) => nameWords.some((n) => n.includes(w))) ? "" : team.shortName;
  const badge = badgeId(team.crest);
  const fields = [team.name, short, team.tla, team.slug === slugify(team.name) ? "" : team.slug!, String(badge ?? ""), aliasWords(team, league, aliases)];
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
    // Série C's local numbers overlap other leagues. Deduplicate by canonical identity.
    const teams = leagueClubs(league, sample).filter((team) => {
      const key = sample ? `${league.code}:${team.id}` : String(registryId(league.code, team.id));
      return !seen.has(key) && seen.add(key);
    });
    if (teams.length) lines.push(`#${league.slug}`, ...teams.map((team) => clubLine(team, league, sample ? [] : clubAliases(registryId(league.code, team.id)))));
  }
  return lines.join("\n");
}

/** The index file's name, versioned by its contents (so the CDN and browsers keep it for a year). */
export const searchIndexName = (body: string) => `clubs.${createHash("sha256").update(body).digest("hex").slice(0, 10)}.txt`;
