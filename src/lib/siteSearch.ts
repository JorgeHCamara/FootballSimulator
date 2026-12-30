import { localCrest } from "./crestImage.ts";
import { COMPETITIONS, isCupLike, type CompetitionConfig } from "../config/competitions.ts";
import { getLeagueBySlug, HOME_LEAGUES, type FlagCode, type LeagueConfig, type SiteLocale } from "../config/leagues.ts";
import type { Team } from "../engine/types.ts";
import { clubPath, slugify } from "./clubs.ts";
import { foldText, searchText } from "./competitionSearch.ts";

/*
 * The header's site-wide search (src/components/SiteSearchDialog.tsx), all in the browser: the competitions from their
 * config (the header has it already), the clubs from the static index built with the site
 * (src/lib/siteSearchIndex.ts), and a few pages. Matching is the home page's filter's (src/lib/competitionSearch.ts:
 * accents and case ignored, every word typed found anywhere), ranked exact name, then start of the name, then start of
 * a word, then anywhere.
 */

export type SearchGroup = "leagues" | "cups" | "clubs" | "pages";
export const SEARCH_GROUPS: readonly SearchGroup[] = ["leagues", "cups", "clubs", "pages"];

/** A result: its group, its address (without the language), what's shown and what it's matched on. */
export interface SearchItem {
  group: SearchGroup;
  key: string;
  href: string;
  name: string;
  /** Under the name: a club's league (its name), a competition's country (its key in Countries). */
  league?: string;
  country?: string;
  flag?: FlagCode;
  team?: Team;
  /** The folded words it's matched on, and the names an exact or starting match counts on. */
  text: string;
  names: string[];
}

/** A crest from the index: a badge ID or a legacy file ("/crests/…"). */
export const crestUrl = (crest: string | undefined) => localCrest(crest);

const unique = (text: string) => [...new Set(text.split(/\s+/).filter(Boolean))].join(" ");

/** A competition's result in the page's language: its name, matched on its name, what people also call it and its simulator's name. */
export function competitionItem(c: CompetitionConfig, locale: SiteLocale): SearchItem {
  return {
    group: isCupLike(c) ? "cups" : "leagues",
    key: `c:${c.slug}`,
    href: `/${c.slug}`,
    name: c.name,
    country: c.country,
    flag: c.flag,
    text: searchText(c, locale),
    names: [foldText(c.name), ...c.aka[locale].split(",").map((a) => foldText(a.trim()))].filter(Boolean),
  };
}

/**
 * The clubs of the index (src/lib/siteSearchIndex.ts: a "#slug" line per league, then a line per club,
 * name|short name|code|slug|crest|aliases) as results, each to its page. A league the site doesn't know is skipped.
 */
export function clubItems(index: string): SearchItem[] {
  const items: SearchItem[] = [];
  let league: LeagueConfig | undefined;
  for (const line of index.split("\n")) {
    if (line.startsWith("#")) {
      league = getLeagueBySlug(line.slice(1));
      continue;
    }
    if (!league || !line) continue;
    const [name = "", short, tla = "", slug, crest, aliases = ""] = line.split("|");
    const shortName = short || name;
    const team: Team = { id: items.length + 1, name, shortName, tla, crest: crestUrl(crest), slug: slug || slugify(name) };
    items.push({
      group: "clubs",
      key: `k:${league.slug}:${team.slug}`,
      href: clubPath(league, team.slug!),
      name,
      league: league.name,
      team,
      text: unique(foldText(`${name} ${shortName} ${tla} ${aliases}`)),
      names: [...new Set([foldText(name), foldText(shortName), foldText(tla)])],
    });
  }
  return items;
}

/** A page of the site's own (Latest odds, My World, the quiz): its name in the page's language. */
export const pageItem = (href: string, name: string): SearchItem => ({
  group: "pages",
  key: `p:${href}`,
  href,
  name,
  text: unique(foldText(`${name} ${href.replace(/[/-]/g, " ")}`)),
  names: [foldText(name)],
});

/** Every competition as results, in the menus' order. */
export const competitionItems = (locale: SiteLocale) => COMPETITIONS.map((c) => competitionItem(c, locale));

/** What's shown before anything is typed: the home page's leagues. */
export const defaultItems = (locale: SiteLocale) =>
  HOME_LEAGUES.map((code) => COMPETITIONS.find((c) => c.code === code)).flatMap((c) => (c ? [competitionItem(c, locale)] : []));

/** How well a result matches what was typed (folded): 0 its name exactly, 1 its name's start, 2 a word's start, 3 anywhere; -1 not at all. */
export function rank(item: SearchItem, query: string): number {
  const q = foldText(query).trim().replace(/\s+/g, " ");
  const words = q.split(" ").filter(Boolean);
  if (!words.length || !words.every((w) => item.text.includes(w))) return -1;
  if (item.names.includes(q)) return 0;
  if (item.names.some((n) => n.startsWith(q))) return 1;
  const own = item.text.split(" ");
  if (words.every((w) => own.some((o) => o.startsWith(w) || o.split("-").some((part) => part.startsWith(w))))) return 2;
  return 3;
}

/** Results in SEARCH_GROUPS' order, except an exact page title comes before partial matches in other groups. */
export function searchSite(items: readonly SearchItem[], query: string, limit = 5): { group: SearchGroup; items: SearchItem[] }[] {
  const ranked = items
    .map((item, order) => ({ item, order, rank: rank(item, query) }))
    .filter((r) => r.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.order - b.order);
  // “Cara a cara” is the Spanish mode name and also matches “Carabao Cup”.
  const groups = ranked[0]?.rank === 0 && ranked[0].item.group === "pages"
    ? ["pages" as const, ...SEARCH_GROUPS.filter(group => group !== "pages")]
    : SEARCH_GROUPS;
  return groups.map((group) => ({ group, items: ranked.filter((r) => r.item.group === group).slice(0, limit).map((r) => r.item) })).filter((g) => g.items.length);
}
