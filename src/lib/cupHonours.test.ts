import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import { LEAGUES, type SiteLocale } from "../config/leagues.ts";
import type { ClubHonours } from "./clubHonours.ts";
import { honoursView } from "./clubHonoursView.ts";
import { cupHonourRows, cupSeasonLabel, mergeCupHonours, parseCupHonours, type CupHonoursData } from "./cupHonours.ts";
import { cupHonoursData, CUP_HONOURS_FILE } from "./cupHonoursData.ts";
import { clubHonoursFor as honoursFor } from "./clubHonoursData.ts";
import { honoursFor as leagueHonoursFor } from "./winnersData.ts";

const league = (slug: string) => LEAGUES.find((l) => l.slug === slug)!;
const data = cupHonoursData();
const messages = (locale: SiteLocale) => JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
const translator = (locale: SiteLocale) => createTranslator({ locale, messages: messages(locale), namespace: "Club" }) as unknown as (key: string, values?: Record<string, string | number>) => string;

/** A small file of the shape the real one has, for the builder's rules. */
const names = (en: string, pt = en, es = en) => ({ en, pt, es });
const tiny = (): CupHonoursData => ({
  retrievedAt: "2026-12-09",
  competitions: {
    cl: { group: "continental", names: names("Champions League", "Liga dos Campeões", "Liga de Campeones"), sources: [{ url: "https://example.org/cl", use: "x" }], predecessor: { name: names("European Cup", "Taça dos Campeões Europeus", "Copa de Europa"), lastYear: 1992 } },
    cup: { group: "cup", country: "Testland", names: names("Test Cup"), sources: [{ url: "https://example.org/cup", use: "x" }] },
  },
  clubs: {
    "1": { name: "Alpha FC", country: "Testland", cup: { titles: 2, titleSeasons: ["1999–00", "2004–05"], lastTitle: "2004–05" }, cl: { titles: 2, titleSeasons: ["1990", "2001"], lastTitle: "2001" } },
    "2": { name: "Beta", country: "Testland", cl: { titles: 1, titleSeasons: ["2010"], lastTitle: "2010" } },
    "3": { name: "Twin", country: "Testland", cup: { titles: 1, titleSeasons: ["2000–01"], lastTitle: "2000–01" } },
    "4": { name: "Twin", country: "Testland", cup: { titles: 1, titleSeasons: ["2003–04"], lastTitle: "2003–04" } },
  },
});

describe("the cup and continental titles file (issue #244)", () => {
  it("parses and validates: ids as keys, counts that match the seasons listed, a source and en/pt/es names on every competition", () => {
    const parsed = parseCupHonours(JSON.parse(readFileSync(CUP_HONOURS_FILE, "utf8")), "file");
    assert.ok(Object.keys(parsed.clubs).length > 200);
    for (const [id, c] of Object.entries(parsed.competitions)) {
      assert.ok(c.sources.length > 0, id);
      for (const lang of ["en", "pt", "es"] as const) assert.ok(c.names[lang], `${id} ${lang}`);
    }
    for (const club of Object.values(parsed.clubs)) {
      assert.ok(LEAGUES.some((l) => l.country === club.country), `${club.name}: ${club.country} is a country of the site`);
    }
  });

  it("rejects a broken file: a count that is not its seasons, an unknown competition, a cup of another country, a missing name", () => {
    const good = tiny();
    assert.doesNotThrow(() => parseCupHonours(good, "t"));
    const wrongCount = tiny();
    wrongCount.clubs["1"]!.cl = { titles: 3, titleSeasons: ["1990", "2001"], lastTitle: "2001" };
    assert.throws(() => parseCupHonours(wrongCount, "t"), /lists 2 seasons for 3 titles/);
    const unknown = tiny();
    unknown.clubs["1"]!.nope = { titles: 1, titleSeasons: ["2000"], lastTitle: "2000" };
    assert.throws(() => parseCupHonours(unknown, "t"), /unknown competition nope/);
    const abroad = tiny();
    abroad.clubs["1"]!.country = "Elsewhere";
    assert.throws(() => parseCupHonours(abroad, "t"), /is a Testland cup/);
    const noName = tiny();
    delete (noName.competitions.cl!.names as Partial<Record<string, string>>).pt;
    assert.throws(() => parseCupHonours(noName, "t"), /no pt name/);
    const noSource = tiny();
    noSource.competitions.cup!.sources = [];
    assert.throws(() => parseCupHonours(noSource, "t"), /needs a source/);
    const lastWrong = tiny();
    lastWrong.clubs["1"]!.cl = { titles: 2, titleSeasons: ["1990", "2001"], lastTitle: "1990" };
    assert.throws(() => parseCupHonours(lastWrong, "t"), /lastTitle is not the last season/);
  });

  it("well-known counts are right (checked against the competitions' own records)", () => {
    const of = (id: string, comp: string) => (data.clubs[id]![comp] as { titles: number } | undefined)?.titles;
    assert.equal(of("86", "cl"), 15, "Real Madrid, European Cup and Champions League");
    assert.equal(of("132", "cl"), 6, "Bayern Munich (the 1973-74 replay is one title)");
    assert.equal(of("359", "facup"), 14, "Arsenal");
    assert.equal(of("819", "lib"), 4, "Flamengo");
    assert.equal(of("7635", "cdb"), 1, "Sport, Copa do Brasil");
    assert.equal(of("1929", "taca"), 26, "Benfica");
    assert.equal(of("139", "knvb"), 20, "Ajax");
    assert.equal(of("359", "cl"), undefined, "Arsenal has no European Cup");
  });

  it("a competition's titles all add up to its seasons (one champion each): the Champions League, the Europa League and the Libertadores", () => {
    const total = (comp: string) => Object.values(data.clubs).reduce((n, c) => n + ((c[comp] as { titles: number } | undefined)?.titles ?? 0), 0);
    // Some winners are not clubs of the site, so the file never holds more than the competition has had.
    assert.ok(total("cl") <= 71 && total("cl") >= 60, String(total("cl")));
    assert.ok(total("el") <= 55 && total("el") >= 45, String(total("el")));
    assert.ok(total("lib") <= 67 && total("lib") >= 55, String(total("lib")));
    assert.ok(total("conf") <= 5);
  });

  it("no club of another country with a domestic cup row; no id shared by two clubs", () => {
    const ids = Object.keys(data.clubs);
    assert.equal(new Set(ids).size, ids.length);
    for (const club of Object.values(data.clubs)) {
      for (const [key, comp] of Object.entries(data.competitions)) {
        if (comp.country && club[key]) assert.equal(club.country, comp.country, `${club.name} ${key}`);
      }
    }
  });
});

describe("a club's cup and continental rows", () => {
  it("lists the domestic cup, then the continental competitions, each with its titles and last title", () => {
    const rows = cupHonourRows(tiny(), { id: 1, name: "Alpha FC" }, "Testland");
    assert.deepEqual(rows.map((r) => [r.slug, r.group, r.titles, r.lastTitle, r.runnerUps, r.thirds]), [["cup", "cup", 2, "2004/05", null, null], ["cl", "continental", 2, "2001", null, null]]);
  });

  it("a competition with no title has no row", () => {
    assert.deepEqual(cupHonourRows(tiny(), { id: 2, name: "Beta" }, "Testland").map((r) => r.slug), ["cl"]);
    assert.deepEqual(cupHonourRows(tiny(), { id: 99, name: "Gamma" }, "Testland"), []);
  });

  it("the predecessor note appears only when the counted titles include the older era", () => {
    const [, cl] = cupHonourRows(tiny(), { id: 1, name: "Alpha FC" }, "Testland");
    assert.deepEqual(cl!.predecessors, ["European Cup"], "a 1990 title is a European Cup title");
    assert.deepEqual(cupHonourRows(tiny(), { id: 2, name: "Beta" }, "Testland")[0]!.predecessors, [], "a 2010 title only");
    const real = cupHonourRows(data, { id: 86, name: "Real Madrid" }, "Spain");
    assert.deepEqual(real.find((r) => r.slug === "cl")!.predecessors, ["European Cup"]);
    assert.deepEqual(real.find((r) => r.slug === "cl")!.predecessorNames, { en: "European Cup", pt: "Taça dos Campeões Europeus", es: "Copa de Europa" });
    assert.deepEqual(cupHonourRows(data, { id: 363, name: "Chelsea" }, "England").find((r) => r.slug === "cl")!.predecessors, [], "Chelsea's titles are 2012 and 2021");
    assert.deepEqual(cupHonourRows(data, { id: 111, name: "Juventus" }, "Italy").find((r) => r.slug === "el")!.predecessors, ["UEFA Cup"]);
    assert.deepEqual(cupHonourRows(data, { id: 102, name: "Villarreal" }, "Spain").find((r) => r.slug === "el")!.predecessors, [], "Villarreal's title is 2021");
  });

  it("matches by id first; an exact folded name in the same country only when no club has the id; a shared name matches nothing", () => {
    const d = tiny();
    // Id 1 is Alpha, whatever the page calls it.
    assert.equal(cupHonourRows(d, { id: 1, name: "Something Else" }, "Testland").length, 2);
    // An id the file lacks, an exact name (folded): found.
    assert.equal(cupHonourRows(d, { id: 70, name: "ALPHA FC" }, "Testland").length, 2);
    // Not in another country, and not by a partial name.
    assert.deepEqual(cupHonourRows(d, { id: 70, name: "Alpha FC" }, "Elsewhere"), []);
    assert.deepEqual(cupHonourRows(d, { id: 70, name: "Alpha" }, "Testland"), []);
    // Two clubs go by "Twin": a name alone can't say which.
    assert.deepEqual(cupHonourRows(d, { id: 70, name: "Twin" }, "Testland"), []);
    // The ones that have the ids are still found by them.
    assert.equal(cupHonourRows(d, { id: 3, name: "Twin" }, "Testland")[0]!.titles, 1);
    // An id of the file never gives a club of another country its rows.
    assert.deepEqual(cupHonourRows(d, { id: 1, name: "Alpha FC" }, "Elsewhere"), []);
  });

  it("a season is written 2019/20; a year stays", () => {
    assert.equal(cupSeasonLabel("2019–20"), "2019/20");
    assert.equal(cupSeasonLabel("2024"), "2024");
  });
});

describe("the merged honours", () => {
  it("Arsenal: the league rows as they are, then the FA Cup and EFL Cup; the lead is the league's", () => {
    const arsenal = { id: 359, name: "Arsenal" };
    const base = leagueHonoursFor(league("premier-league"), arsenal)!;
    const merged = honoursFor(league("premier-league"), arsenal)!;
    assert.deepEqual(merged.rows.slice(0, base.rows.length), base.rows, "the league rows are untouched");
    assert.deepEqual(merged.rows.slice(base.rows.length).map((r) => [r.slug, r.group, r.titles]), [["facup", "cup", 14], ["eflcup", "cup", 2]]);
    assert.deepEqual(merged.lead, base.lead, "the lead sentence is untouched");
  });

  it("Real Madrid: League, Domestic cup and Continental, in that order", () => {
    const merged = honoursFor(league("la-liga"), { id: 86, name: "Real Madrid" })!;
    const groups = merged.rows.map((r) => r.group);
    assert.deepEqual(groups, [...groups].sort((a, b) => ["league", "cup", "continental"].indexOf(a) - ["league", "cup", "continental"].indexOf(b)));
    assert.ok(groups.includes("league") && groups.includes("cup") && groups.includes("continental"));
  });

  it("a club of a country with no history file gets a block from its cup and continental titles (Benfica, Seattle Sounders)", () => {
    const benfica = honoursFor(league("primeira-liga"), { id: 1929, name: "Benfica" })!;
    assert.deepEqual(benfica.rows.map((r) => [r.slug, r.titles]), [["taca", 26], ["cl", 2]]);
    assert.equal(leagueHonoursFor(league("primeira-liga"), { id: 1929, name: "Benfica" }), undefined);
    const seattle = honoursFor(league("mls"), { id: 9726, name: "Seattle Sounders FC" })!;
    assert.deepEqual(seattle.rows.map((r) => [r.slug, r.group, r.titles]), [["usoc", "cup", 4]]);
  });

  it("a club with no title anywhere has no block; a club with league placings only keeps today's block", () => {
    assert.equal(honoursFor(league("premier-league"), { id: 999999, name: "Nobody FC" }), undefined);
    const league_only = honoursFor(league("premier-league"), { id: 392, name: "Birmingham City" })!;
    assert.deepEqual(league_only.rows.map((r) => r.group).filter((g) => g !== "league"), ["cup"], "Birmingham City: an EFL Cup");
  });

  it("with no league honour the lead is the best cup or continental title, the continental one on a tie", () => {
    const rows = cupHonourRows(tiny(), { id: 1, name: "Alpha FC" }, "Testland");
    assert.equal(mergeCupHonours(undefined, rows)!.lead.slug, "cl", "2 and 2: the continental competition");
    const benfica = honoursFor(league("primeira-liga"), { id: 1929, name: "Benfica" })!;
    assert.equal(benfica.lead.slug, "taca");
    assert.equal(benfica.lead.group, "cup");
    assert.equal(mergeCupHonours(undefined, []), undefined);
  });
});

describe("the honours block's rows and copy", () => {
  const view = (locale: "en" | "pt" | "es", h: ClubHonours, club: string) => honoursView(h, club, locale, translator(locale) as never);

  it("group labels open each group, only when the block has more than one; a cup row has no link and no runner-up or third", () => {
    const real = view("en", honoursFor(league("la-liga"), { id: 86, name: "Real Madrid" })!, "Real Madrid");
    assert.deepEqual(real.rows.filter((r) => r.groupLabel).map((r) => r.groupLabel), ["League", "Domestic cup", "Continental"]);
    const cup = real.rows.find((r) => r.group === "cup")!;
    assert.equal(cup.href, null);
    assert.equal(cup.runnerUps, null);
    assert.equal(cup.thirds, null);
    assert.ok(real.rows.find((r) => r.group === "league")!.href?.endsWith("/past-winners"));
    const seattle = view("en", honoursFor(league("mls"), { id: 9726, name: "Seattle Sounders FC" })!, "Seattle Sounders FC");
    assert.deepEqual(seattle.rows.map((r) => r.groupLabel), [null], "one group: no label");
  });

  it("the competition names are as each language writes them", () => {
    const h = honoursFor(league("la-liga"), { id: 86, name: "Real Madrid" })!;
    const row = (locale: "en" | "pt" | "es", slug: string) => view(locale, h, "Real Madrid").rows.find((r) => r.slug === slug)!;
    assert.equal(row("en", "cl").name, "Champions League");
    assert.equal(row("pt", "cl").name, "Liga dos Campeões");
    assert.equal(row("es", "cl").name, "Liga de Campeones");
    assert.equal(row("pt", "el").name, "Liga Europa");
    assert.equal(row("es", "copadelrey").name, "Copa del Rey");
    assert.equal(row("en", "cl").includes, "Incl. European Cup");
    assert.equal(row("pt", "cl").includes, "Inclui Taça dos Campeões Europeus");
    assert.equal(row("es", "cl").includes, "Incluye Copa de Europa");
    const flamengo = honoursFor(league("brasileirao"), { id: 819, name: "Flamengo" })!;
    assert.equal(view("pt", flamengo, "Flamengo").rows.find((r) => r.slug === "lib")!.name, "Copa Libertadores");
    assert.equal(view("es", flamengo, "Flamengo").rows.find((r) => r.slug === "cdb")!.groupLabel, "Copa nacional");
    assert.equal(view("pt", flamengo, "Flamengo").rows.find((r) => r.slug === "cdb")!.groupLabel, "Copa nacional");
    assert.equal(view("en", flamengo, "Flamengo").rows.find((r) => r.slug === "cdb")!.groupLabel, "Domestic cup");
  });

  it("the lead for a club with only cup or continental titles is a plain fact, in all three languages", () => {
    const benfica = honoursFor(league("primeira-liga"), { id: 1929, name: "Benfica" })!;
    assert.equal(view("en", benfica, "Benfica").lead, "Benfica: Taça de Portugal, 26 titles, most recently in 2017.");
    assert.equal(view("pt", benfica, "Benfica").lead, "Benfica: Taça de Portugal, 26 títulos, o último em 2017.");
    assert.equal(view("es", benfica, "Benfica").lead, "Benfica: Taça de Portugal, 26 títulos, el último en 2017.");
    const sport = honoursFor(league("brasileirao"), { id: 7635, name: "Sport" });
    assert.match(view("en", sport!, "Sport").lead, /^Sport/);
  });

  it("the singular lead: one title, in its season", () => {
    const one = mergeCupHonours(undefined, cupHonourRows(tiny(), { id: 3, name: "Twin" }, "Testland"))!;
    assert.equal(view("en", one, "Twin").lead, "Twin: Test Cup, 1 title, in 2000/01.");
    assert.equal(view("pt", one, "Twin").lead, "Twin: Test Cup, 1 título, em 2000/01.");
    assert.equal(view("es", one, "Twin").lead, "Twin: Test Cup, 1 título, en 2000/01.");
  });

  it("no dash in any new copy (the competition names and the notes)", () => {
    const text = JSON.stringify(Object.values(data.competitions).map((c) => [c.names, c.predecessor?.name]));
    assert.doesNotMatch(text, /[—–]/);
    for (const locale of ["en", "pt", "es"] as const) assert.doesNotMatch(JSON.stringify(messages(locale).Club.honours), /[—–]/);
  });
});
