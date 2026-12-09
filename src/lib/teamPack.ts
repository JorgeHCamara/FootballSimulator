import type { Team } from "../engine/types.ts";

/*
 * A league's (or a cup's) clubs as the page sends them to a client component (issue #238). As objects, every club
 * repeats its key names, its crest's address and the club page's address, which is its league's and its own slug: about
 * 230 bytes a club on a live page. Packed, the clubs are one table: each club a row of values, the crests' common
 * address and the club pages' prefixes ("/premier-league/team/") said once. unpackTeams gives back exactly the objects that went in (the same
 * keys in the same order), so what the component computes and shows is the same. A club of any other shape (another
 * key, another order, a page that isn't its league's and its slug) travels as it is.
 */

/**
 * [id, name, shortName, tla], and for a club with a crest or its own page: [..., crest (after `crestBase`) or 0, slug or 0]
 * and, for a page that isn't under the first prefix (a cup's clubs come from several leagues), that prefix's index.
 */
type Row = [number, string, string, string] | [number, string, string, string, string | 0, string | 0] | [number, string, string, string, string | 0, string | 0, number];

export interface PackedTeams {
  packed: 1;
  /** The start every crest address shares (up to a "/"); each row holds the rest. */
  crestBase: string;
  /** The starts of the club pages' addresses ("/premier-league/team/": the row's slug follows); a row names its own by index, the first when it names none. */
  pagePrefixes: string[];
  rows: (Row | Team)[];
}

/** What a client component takes: clubs as they are, or packed. */
export type TeamsInput = readonly Team[] | PackedTeams;

const ORDER = ["id", "name", "shortName", "tla", "crest", "slug", "page"] as const;

/** The longest start of `urls` they all share, cut after its last "/" ("" when they share none). */
export function commonBase(urls: readonly string[]): string {
  if (!urls.length) return "";
  let prefix = urls[0]!;
  for (const url of urls) {
    let i = 0;
    while (i < prefix.length && i < url.length && prefix[i] === url[i]) i++;
    prefix = prefix.slice(0, i);
  }
  return prefix.slice(0, prefix.lastIndexOf("/") + 1);
}

/** The keys a club holds, in the order they sit: they must be ORDER's, in ORDER's order, for a row to give the club back. */
const keysOf = (team: Team): string => Object.keys(team).join(",");

/** `leagueSlug`: the page's address is `/${leagueSlug}/team/${slug}` for the clubs that have one (the others' prefixes are taken from their pages). */
export function packTeams(teams: readonly Team[], leagueSlug: string): PackedTeams {
  const pagePrefixes = [`/${leagueSlug}/team/`];
  const crestBase = commonBase(teams.flatMap((t) => (t.crest ? [t.crest] : [])));
  const rows = teams.map((t): Row | Team => {
    const crested = t.crest !== undefined;
    const paged = t.slug !== undefined || t.page !== undefined;
    const expected = ORDER.filter((key) => (key === "crest" ? crested : key === "slug" ? t.slug !== undefined : key === "page" ? t.page !== undefined : true)).join(",");
    if (keysOf(t) !== expected) return t;
    if (!crested && !paged) return [t.id, t.name, t.shortName, t.tla];
    // A page is its prefix and the club's slug, the prefix ending "/team/".
    if (t.page !== undefined && (t.slug === undefined || !t.page.endsWith(t.slug) || !t.page.slice(0, t.page.length - t.slug.length).endsWith("/team/"))) return t;
    if (t.slug !== undefined && t.page === undefined) return t;
    if (t.crest !== undefined && (t.crest === "" || !t.crest.startsWith(crestBase))) return t;
    const crest = t.crest === undefined ? 0 : t.crest.slice(crestBase.length);
    if (t.slug === undefined || t.page === undefined) return [t.id, t.name, t.shortName, t.tla, crest, 0];
    const prefix = t.page.slice(0, t.page.length - t.slug.length);
    let index = pagePrefixes.indexOf(prefix);
    if (index === -1) index = pagePrefixes.push(prefix) - 1;
    return index === 0 ? [t.id, t.name, t.shortName, t.tla, crest, t.slug] : [t.id, t.name, t.shortName, t.tla, crest, t.slug, index];
  });
  return { packed: 1, crestBase, pagePrefixes, rows };
}

export const isPackedTeams = (input: TeamsInput): input is PackedTeams => !Array.isArray(input) && (input as PackedTeams).packed === 1;

/** The clubs as objects: the array itself when it isn't packed. */
export function unpackTeams(input: TeamsInput): Team[] {
  if (!isPackedTeams(input)) return input as Team[];
  return input.rows.map((row): Team => {
    if (!Array.isArray(row)) return row;
    const [id, name, shortName, tla, crest, slug, prefix] = row;
    return {
      id,
      name,
      shortName,
      tla,
      ...(crest !== undefined && crest !== 0 ? { crest: `${input.crestBase}${crest}` } : {}),
      ...(slug !== undefined && slug !== 0 ? { slug, page: `${input.pagePrefixes[prefix ?? 0]}${slug}` } : {}),
    };
  });
}
