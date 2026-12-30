import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPETITIONS } from "../config/competitions.ts";
import { getLeagueByCode, HOME_LEAGUES } from "../config/leagues.ts";
import { registeredSlug, registryId } from "./clubRegistry.ts";
import { clubPath, hasClubPages, slugify, withClubPages } from "./clubs.ts";
import { clubItems, competitionItems, crestUrl, defaultItems, pageItem, rank, searchSite, type SearchItem } from "./siteSearch.ts";
import { buildSearchIndex, clubLine, leagueClubs, searchIndexName } from "./siteSearchIndex.ts";

const index = buildSearchIndex({ sample: false });
const clubs = clubItems(index);
const items = (locale: "en" | "pt" | "es") => [...competitionItems(locale), pageItem("/odds", "Latest odds"), pageItem("/quiz", "Quiz"), ...clubs];
const names = (results: ReturnType<typeof searchSite>, group?: string) =>
  results.filter((g) => !group || g.group === group).flatMap((g) => g.items.map((i) => i.name));
const first = (query: string, group: string, locale: "en" | "pt" | "es" = "en") => searchSite(items(locale), query).find((g) => g.group === group)?.items[0];

test("accents are ignored both ways", () => {
  assert.equal(first("sao paulo", "clubs")?.name, "São Paulo");
  assert.equal(first("são paulo", "clubs")?.name, "São Paulo");
  assert.equal(first("gremio", "clubs")?.name, "Grêmio");
  assert.equal(first("Grêmio", "clubs")?.name, "Grêmio");
  assert.equal(first("brasileirao", "leagues")?.name, "Brasileirão Série A");
  assert.ok(names(searchSite(items("en"), "atletico"), "clubs").includes("Atlético Madrid"));
});

test("competitions: names, what people also call them in the page's language, cups and continental ones", () => {
  assert.equal(first("fa cup", "cups")?.name, "FA Cup");
  assert.equal(first("champions", "cups")?.href, "/champions-league");
  assert.equal(first("libertadores", "cups")?.href, "/copa-libertadores");
  // "Copa da Inglaterra" is the FA Cup in Portuguese only.
  assert.equal(first("copa da inglaterra", "cups", "pt")?.name, "FA Cup");
  assert.equal(searchSite(competitionItems("en"), "copa da inglaterra").length, 0);
  assert.equal(first("carabao", "cups")?.name, "EFL Cup");
  assert.equal(first("premier", "leagues")?.href, "/premier-league");
});

test("partial words, several words in any order, short names and codes", () => {
  assert.equal(first("fla", "clubs")?.name, "Flamengo");
  assert.equal(first("FLA", "clubs")?.name, "Flamengo");
  assert.equal(first("wolves", "clubs")?.name, "Wolverhampton Wanderers");
  assert.equal(first("united manchester", "clubs")?.name, "Manchester United");
  assert.equal(first("man city", "clubs")?.name, "Manchester City");
  assert.equal(first("palm", "clubs")?.name, "Palmeiras");
  assert.equal(first("inter milano", "clubs")?.name, "Inter");
});

test("ranking: the exact name, then its start, then a word's start, then anywhere; groups in order, five each", () => {
  const item = (name: string, extra = ""): SearchItem => ({ group: "clubs", key: name, href: "/", name, text: `${name.toLowerCase()} ${extra}`.trim(), names: [name.toLowerCase()] });
  assert.equal(rank(item("Santos"), "santos"), 0);
  assert.equal(rank(item("Santos"), "san"), 1);
  assert.equal(rank(item("Vasco da Gama"), "gama"), 2);
  assert.equal(rank(item("Athletico-PR", "athletico-pr"), "pr"), 2);
  assert.equal(rank(item("Corinthians"), "rinth"), 3);
  assert.equal(rank(item("Corinthians"), "palmeiras"), -1);
  const ordered = searchSite([item("Vasco da Gama"), item("Gama"), item("Gamarra"), item("Algama")], "gama");
  assert.deepEqual(names(ordered), ["Gama", "Gamarra", "Vasco da Gama", "Algama"]);
  const results = searchSite(items("en"), "a");
  assert.deepEqual(
    results.map((g) => g.group),
    ["leagues", "cups", "clubs", "pages"].filter((g) => results.some((r) => r.group === g)),
  );
  for (const g of results) assert.ok(g.items.length <= 5);
  assert.deepEqual(searchSite(items("en"), "zzzz"), []);
});

test("the exact Spanish Head-to-Head name opens the mode before the Carabao Cup", () => {
  const results = searchSite([...items("es"), pageItem("/head-to-head", "Cara a cara")], "cara a cara");
  assert.equal(results[0]?.items[0]?.href, "/head-to-head");
  assert.ok(results.some(group => group.items.some(item => item.href === "/efl-cup")));
});

test("before anything is typed: the home page's leagues", () => {
  assert.deepEqual(
    defaultItems("en").map((i) => i.href),
    HOME_LEAGUES.map((code) => `/${getLeagueByCode(code)!.slug}`),
  );
});

test("the index: every club with a page once, each to the page withClubPages gives it", () => {
  const leagues = COMPETITIONS.filter((c) => "code" in c && getLeagueByCode(c.code) && hasClubPages(getLeagueByCode(c.code)!));
  const keys = new Set<string>();
  const expected = new Set<number>();

  for (const c of leagues) {
    const league = getLeagueByCode(c.code)!;
    const teams = leagueClubs(league, false);
    assert.ok(teams.length > 0, `${league.code}: clubs in the index`);
    const pages = withClubPages(league, teams, team => registeredSlug(league.code, registryId(league.code, team.id)));
    for (const team of pages) {
      expected.add(registryId(league.code, team.id));
      keys.add(clubPath(league, team.slug!));
    }
  }
  assert.equal(clubs.length, expected.size);
  assert.equal(new Set(clubs.map((c) => c.href)).size, clubs.length, "no club twice");
  for (const club of clubs) assert.ok(keys.has(club.href), `${club.name}: ${club.href} is a club page`);
  // A drift copy's own page paths are what the index links to.
  for (const club of clubItems(buildSearchIndex({ sample: false })).slice(0, 50)) assert.match(club.href, /^\/[a-z0-9-]+\/team\/[a-z0-9-]+$/);
  // No continental competition has club pages: their clubs are under their own league.
  for (const slug of ["champions-league", "europa-league", "copa-libertadores"]) assert.ok(!index.includes(`#${slug}\n`));
});

test("the index's lines: short fields, crests rebuilt, the site's own crests kept", () => {
  const arsenal = clubs.find((c) => c.name === "Arsenal")!;
  assert.equal(arsenal.href, "/premier-league/team/arsenal");
  assert.equal(arsenal.team?.crest, "/badges/v1/64/359.webp");
  assert.equal(crestUrl("359"), "/badges/v1/64/359.webp");
  assert.equal(crestUrl("/crests/serie-c/64052.png"), "/badges/v1/64/21888.webp");
  assert.equal(crestUrl(""), undefined);
  const serieC = clubs.find((c) => c.href.startsWith("/brasileirao-serie-c/"))!;
  assert.match(serieC.team!.crest!, /^\/badges\/v1\/64\/\d+\.webp$/);
  const league = getLeagueByCode("PL")!;
  assert.equal(clubLine({ id: 1, name: "Arsenal", shortName: "Arsenal", tla: "ARS", crest: "https://a.espncdn.com/i/teamlogos/soccer/500/359.png", slug: "arsenal" }, league), "Arsenal||ARS||359");
  assert.equal(clubLine({ id: 2, name: "Wolverhampton Wanderers", shortName: "Wolves", tla: "WOL", slug: "wolverhampton-wanderers" }, league), "Wolverhampton Wanderers|Wolves|WOL");
  assert.equal(clubLine({ id: 3, name: "Nacional", shortName: "Nacional", tla: "NAC", slug: "nacional-3" }, league), "Nacional||NAC|nacional-3");
  assert.throws(() => clubLine({ id: 4, name: "A|B", shortName: "A", tla: "A", slug: slugify("A|B") }, league));
  assert.match(searchIndexName(index), /^clubs\.[0-9a-f]{10}\.txt$/);
  assert.equal(searchIndexName(index), searchIndexName(buildSearchIndex({ sample: false })), "the same name for the same index");
});

test("a sample build's index: the sample leagues' clubs, as their pages have them", () => {
  const sample = clubItems(buildSearchIndex({ sample: true }));
  const pl = getLeagueByCode("PL")!;
  const plClubs = sample.filter((c) => c.href.startsWith("/premier-league/team/"));
  assert.equal(plClubs.length, pl.teams);
  // Série C is the site's own data, real clubs in a sample build too.
  assert.ok(sample.some((c) => c.name === "Amazonas" && c.href.startsWith("/brasileirao-serie-c/team/")));
});
