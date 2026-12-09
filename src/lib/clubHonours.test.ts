import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import { LEAGUES, type SiteLocale } from "../config/leagues.ts";
import { HONOURS_TIER, HONOURS_UNIFIED } from "../config/honours.ts";
import { buildHonoursIndex, clubHonours, isOwnCompetition, seasonLabel } from "./clubHonours.ts";
import { fold, pastWinnersArticle, mostTitles, type HistoryPlacing, type HistorySeason, type LeagueHistory } from "./winners.ts";
import { honoursView } from "./clubHonoursView.ts";
// These tests are about the league rows (the Past Winners files, issue #235); the cup and continental rows are tested in cupHonours.test.ts.
import { historySlugs, leagueHonoursFor as honoursFor, leagueHistory, leagueWinners } from "./winnersData.ts";

const league = (slug: string) => LEAGUES.find((l) => l.slug === slug)!;
/** A club's title seasons in a history file, oldest first, read straight from the file. */
const dataTitles = (slug: string, id: number) => leagueHistory(slug)!.seasons.filter((s) => s.champion?.footsimuId === id);

const placing = (name: string, id: number | null, extra: Partial<HistoryPlacing> = {}): HistoryPlacing => ({
  name,
  currentName: name,
  footsimuId: id,
  footsimuSlug: null,
  footsimuPath: null,
  points: null,
  ...extra,
});
const season = (s: string, champion: HistoryPlacing | null, runnerUp: HistoryPlacing | null, third: HistoryPlacing | null): HistorySeason => ({
  season: s,
  startYear: Number(s.slice(0, 4)),
  tournament: null,
  status: "completed",
  competition: "Test League",
  format: "league",
  notes: [],
  champion,
  runnerUp,
  third,
});
const history = (slug: string, seasons: HistorySeason[]): LeagueHistory => ({ league: "Test League", footsimuSlug: slug, footsimuCode: "TST", country: "Testland", seasons });
const index = (...files: LeagueHistory[]) => buildHonoursIndex(files.map((h) => ({ slug: h.footsimuSlug, name: h.league, history: h })));

describe("club honours (issue #235)", () => {
  it("a multi-title club: counts in the top flight, runner-ups and thirds, and the last title (Arsenal), worded by tier", () => {
    const h = honoursFor(league("premier-league"), { id: 359, name: "Arsenal" })!;
    const [top] = h.rows;
    const titles = dataTitles("premier-league", 359);
    assert.equal(top!.slug, "premier-league");
    assert.equal(top!.titles, titles.length);
    assert.ok(top!.runnerUps! > 0 && top!.thirds! > 0);
    assert.equal(top!.lastTitle, seasonLabel(titles.at(-1)!.season));
    // Most of its titles were won as the Football League First Division: not "Premier League" titles.
    assert.ok(titles.some((s) => s.competition !== "Premier League"));
    assert.ok(top!.predecessors.includes("Football League First Division"));
    assert.ok(!top!.predecessors.includes("Premier League"));
    assert.deepEqual(h.lead, { kind: "titles", slug: "premier-league", name: "Premier League", count: titles.length, season: top!.lastTitle, tiered: { tier: 1, country: "England" } });
  });

  it("matches the Past Winners page: the same title count as its 'Most titles'", () => {
    for (const [slug, id, name] of [
      ["premier-league", 359, "Arsenal"],
      ["la-liga", 86, "Real Madrid"],
      ["brasileirao", 819, "Flamengo"],
    ] as const) {
      const rows = leagueWinners(slug)!;
      const top = mostTitles(rows, 50).find((c) => c.id === id)!;
      const h = honoursFor(league(slug), { id, name })!;
      assert.equal(h.rows.find((r) => r.slug === slug)!.titles, top.titles, `${name}: titles`);
    }
  });

  it("a club with titles only in the second tier (Birmingham City) leads with that competition", () => {
    const h = honoursFor(league("premier-league"), { id: 392, name: "Birmingham City" })!;
    assert.deepEqual(h.rows.map((r) => r.slug), ["championship"]);
    assert.equal(h.lead.kind, "titles");
    assert.equal(h.lead.slug, "championship");
    const titles = dataTitles("championship", 392);
    assert.equal(h.rows[0]!.titles, titles.length);
    // Every one was won in the Football League Second Division, not as the "Championship".
    assert.deepEqual(h.lead.tiered, { tier: 2, country: "England" });
    assert.ok(titles.every((s) => s.competition === "Football League Second Division"));
  });

  it("a club whose counted seasons are all the league's own name keeps the league's name (Leicester City's one title)", () => {
    const h = honoursFor(league("premier-league"), { id: 375, name: "Leicester City" })!;
    const top = h.rows.find((r) => r.slug === "premier-league")!;
    assert.deepEqual(dataTitles("premier-league", 375).map((s) => s.competition), ["Premier League"]);
    assert.equal(top.titles, 1);
    assert.ok(!top.predecessors.includes("Premier League"));
    assert.equal(h.lead.tiered, null);
  });

  it("La Liga and the Brasileirão have no predecessor, so no tier wording and no note", () => {
    for (const [slug, id, name] of [["la-liga", 86, "Real Madrid"], ["brasileirao", 819, "Flamengo"]] as const) {
      const h = honoursFor(league(slug), { id, name })!;
      assert.equal(h.lead.tiered, null, slug);
      assert.ok(h.rows.every((r) => r.predecessors.length === 0), slug);
    }
  });

  it("every history file with predecessor competitions has a tier (and a nation word in each language): a file is never worded by a name it wasn't played under", () => {
    for (const slug of historySlugs()) {
      const h = leagueHistory(slug)!;
      const source = { history: h, unified: HONOURS_UNIFIED.has(slug) };
      if (!h.seasons.some((s) => !isOwnCompetition(source, s.competition))) continue;
      assert.ok(HONOURS_TIER[slug], `${slug}: has predecessor competitions, needs a tier in src/config/honours.ts`);
      for (const locale of ["en", "pt", "es"] as const) assert.ok(messages(locale).Club.honours.nation[h.country], `${locale}: a nation word for ${h.country}`);
    }
  });

  it("a section of a competition ('2. Bundesliga Nord') is the league's own, not a predecessor", () => {
    const source = { history: { league: "2. Bundesliga" } as LeagueHistory };
    assert.ok(isOwnCompetition(source, "2. Bundesliga Nord"));
    assert.ok(isOwnCompetition(source, "2. Bundesliga"));
    assert.ok(!isOwnCompetition(source, "Oberliga"));
  });

  it("a club with runner-up and third finishes only (Southampton): the lead is its runner-up", () => {
    const h = honoursFor(league("premier-league"), { id: 376, name: "Southampton" })!;
    assert.ok(h.rows.every((r) => r.titles === 0 && r.lastTitle === null));
    assert.equal(h.lead.kind, "runnerUp");
    assert.equal(h.lead.season, null);
  });

  it("a club with no top-three finish has no honours; neither does a country without a history file", () => {
    assert.equal(honoursFor(league("premier-league"), { id: 999999, name: "Nobody FC" }), undefined);
    assert.equal(honoursFor(league("mls"), { id: 1, name: "Inter Miami CF" }), undefined);
    assert.equal(honoursFor(league("primeira-liga"), { id: 1, name: "Benfica" }), undefined);
  });

  it("a Spanish club's honours come from La Liga's file; a Brazilian club's from the three Brasileirão files", () => {
    assert.deepEqual(honoursFor(league("la-liga"), { id: 86, name: "Real Madrid" })!.rows[0]!.slug, "la-liga");
    const slugs = LEAGUES.filter((l) => l.country === "Brazil").map((l) => l.slug);
    for (const r of honoursFor(league("brasileirao"), { id: 819, name: "Flamengo" })!.rows) assert.ok(slugs.includes(r.slug));
  });

  it("matches by id first; the name is not looked at when an id matches", () => {
    const i = index(history("one", [season("2000-01", placing("Alpha", 1), placing("Beta", 2), placing("Gamma", 3))]));
    // Id 1 is Alpha, whatever name the page calls it.
    assert.equal(clubHonours(i, { id: 1, name: "Something Else" })!.rows[0]!.titles, 1);
    // Id 2 isn't Alpha even when the page's name is "Alpha".
    const other = clubHonours(i, { id: 2, name: "Alpha" })!;
    assert.equal(other.rows[0]!.titles, 0);
    assert.equal(other.lead.kind, "runnerUp");
  });

  it("falls back to an exact name match (folded) for a club the history has no id for", () => {
    const i = index(history("one", [season("1990-91", placing("Rio Branco", null), placing("Beta", 2), null), season("1991-92", placing("Rio Branco", null), null, null)]));
    const h = clubHonours(i, { id: 55, name: "RIO Branco" })!;
    assert.equal(h.rows[0]!.titles, 2);
    assert.equal(h.rows[0]!.lastTitle, "1991/92");
    const accents = index(history("one", [season("2000-01", placing("Grêmio Foot-Ball", null), null, null)]));
    assert.equal(clubHonours(accents, { id: 9, name: "GREMIO FOOT-BALL" })!.rows[0]!.titles, 1);
    assert.equal(fold("Grêmio"), "gremio");
    assert.equal(clubHonours(accents, { id: 9, name: "Gremio Foot" }), undefined, "a partial name is no match");
  });

  it("an ambiguous name matches nothing: another club with an id goes by it", () => {
    const i = index(history("one", [season("2000-01", placing("Athletic", null), placing("Athletic", 77), null)]));
    assert.equal(clubHonours(i, { id: 5, name: "Athletic" }), undefined);
    // The club that has the id is still found by it.
    assert.equal(clubHonours(i, { id: 77, name: "Athletic" })!.rows[0]!.runnerUps, 1);
  });

  it("a shared place counts for each club in it; a tie never adds titles", () => {
    const i = index(history("one", [season("2000-01", placing("A", 1), placing("B", 2, { tiedWith: [placing("C", 3)] }), placing("D", 4))]));
    assert.equal(clubHonours(i, { id: 3, name: "C" })!.rows[0]!.runnerUps, 1);
    assert.equal(clubHonours(i, { id: 2, name: "B" })!.rows[0]!.runnerUps, 1);
    assert.equal(clubHonours(i, { id: 1, name: "A" })!.rows[0]!.titles, 1);
  });

  it("a season with no champion (revoked, not held) counts for nobody", () => {
    const i = index(history("one", [season("2000-01", null, placing("B", 2), null)]));
    assert.equal(clubHonours(i, { id: 2, name: "B" })!.rows[0]!.titles, 0);
  });

  it("the last title is the newest season, and lists competitions in the order given", () => {
    const a = history("top", [season("2010-11", placing("X", 1), null, null), season("1990-91", placing("X", 1), null, null), season("2001-02", placing("X", 1), null, null)]);
    const b = history("second", [season("1980-81", placing("X", 1), null, null)]);
    const h = clubHonours(index(a, b), { id: 1, name: "X" })!;
    assert.deepEqual(h.rows.map((r) => [r.slug, r.titles, r.lastTitle]), [["top", 3, "2010/11"], ["second", 1, "1980/81"]]);
  });

  it("a calendar-year season is written as the year", () => {
    const i = index(history("one", [season("2025", placing("X", 1), null, null)]));
    assert.equal(clubHonours(i, { id: 1, name: "X" })!.rows[0]!.lastTitle, "2025");
  });
});

const messages = (locale: SiteLocale) => JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
const lead = (locale: SiteLocale, kind: string, values: Record<string, string | number>) => {
  const t = createTranslator({ locale, messages: messages(locale), namespace: "Club" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
  return t(`honours.lead.${kind}`, values);
};

describe("the honours lead sentence", () => {
  const v = (name: string, count: number, locale: string, season = "2003/04") => ({ club: "Arsenal", count, league: name, article: pastWinnersArticle(name, locale), season });

  it("English: singular and plural, with the league's article", () => {
    assert.equal(lead("en", "titles", v("Premier League", 13, "en")), "Arsenal have won the Premier League 13 times, most recently in 2003/04.");
    assert.equal(lead("en", "titles", v("Premier League", 1, "en")), "Arsenal have won the Premier League once, in 2003/04.");
    assert.equal(lead("en", "titles", v("La Liga", 2, "en")), "Arsenal have won La Liga 2 times, most recently in 2003/04.");
    assert.equal(lead("en", "runnerUp", v("Championship", 1, "en")), "Arsenal have finished runners-up in the Championship once.");
    assert.equal(lead("en", "runnerUp", v("Championship", 3, "en")), "Arsenal have finished runners-up in the Championship 3 times.");
    assert.equal(lead("en", "third", v("Premier League", 1, "en")), "Arsenal have finished third in the Premier League once.");
    assert.equal(lead("en", "third", v("Premier League", 4, "en")), "Arsenal have finished third in the Premier League 4 times.");
  });

  it("Portuguese: singular and plural, with the league's article", () => {
    assert.equal(lead("pt", "titles", { ...v("Brasileirão Série A", 9, "pt"), club: "Flamengo", season: "2025" }), "Flamengo tem 9 títulos do Brasileirão Série A, o último em 2025.");
    assert.equal(lead("pt", "titles", { ...v("Brasileirão Série A", 1, "pt"), club: "Sport", season: "1987" }), "Sport tem um título do Brasileirão Série A, conquistado em 1987.");
    assert.equal(lead("pt", "titles", v("Premier League", 13, "pt")), "Arsenal tem 13 títulos da Premier League, o último em 2003/04.");
    assert.equal(lead("pt", "runnerUp", v("Premier League", 1, "pt")), "Arsenal foi vice-campeão da Premier League uma vez.");
    assert.equal(lead("pt", "runnerUp", v("Premier League", 2, "pt")), "Arsenal foi vice-campeão da Premier League 2 vezes.");
    assert.equal(lead("pt", "third", v("Brasileirão Série A", 1, "pt")), "Arsenal terminou em terceiro lugar no Brasileirão Série A uma vez.");
    assert.equal(lead("pt", "third", v("Premier League", 3, "pt")), "Arsenal terminou em terceiro lugar na Premier League 3 vezes.");
  });

  it("Spanish: singular and plural, with the league's article", () => {
    assert.equal(lead("es", "titles", { ...v("La Liga", 36, "es"), club: "Real Madrid", season: "2023/24" }), "Real Madrid suma 36 títulos de La Liga, el último en 2023/24.");
    assert.equal(lead("es", "titles", { ...v("La Liga", 1, "es"), club: "Betis", season: "1934/35" }), "Betis suma un título de La Liga, conseguido en 1934/35.");
    assert.equal(lead("es", "titles", v("Premier League", 2, "es")), "Arsenal suma 2 títulos de la Premier League, el último en 2003/04.");
    assert.equal(lead("es", "runnerUp", v("Premier League", 1, "es")), "Arsenal ha sido subcampeón de la Premier League una vez.");
    assert.equal(lead("es", "runnerUp", v("Premier League", 5, "es")), "Arsenal ha sido subcampeón de la Premier League 5 veces.");
    assert.equal(lead("es", "third", v("La Liga", 1, "es")), "Arsenal ha terminado tercero en La Liga una vez.");
    assert.equal(lead("es", "third", v("Premier League", 6, "es")), "Arsenal ha terminado tercero en la Premier League 6 veces.");
  });

  const tiered = (locale: SiteLocale, kind: string, count: number, season = "2025/26") => {
    const t = createTranslator({ locale, messages: messages(locale), namespace: "Club" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
    return t(`honours.leadTier.${kind}`, { club: "Arsenal", count, nation: t("honours.nation.England"), tier: t("honours.tier.1"), tierNoun: t("honours.tierNoun.1"), season });
  };

  it("a count that includes a predecessor competition is worded by tier and country, singular and plural, in all three languages", () => {
    assert.equal(tiered("en", "titles", 14), "Arsenal have been English top-flight champions 14 times, most recently in 2025/26.");
    assert.equal(tiered("en", "titles", 1), "Arsenal have been English top-flight champions once, in 2025/26.");
    assert.equal(tiered("en", "runnerUp", 12), "Arsenal have finished runners-up in the English top flight 12 times.");
    assert.equal(tiered("en", "runnerUp", 1), "Arsenal have finished runners-up in the English top flight once.");
    assert.equal(tiered("en", "third", 9), "Arsenal have finished third in the English top flight 9 times.");
    assert.equal(tiered("pt", "titles", 14), "Arsenal foi campeão da primeira divisão inglesa 14 vezes, a última em 2025/26.");
    assert.equal(tiered("pt", "titles", 1), "Arsenal foi campeão da primeira divisão inglesa uma vez, em 2025/26.");
    assert.equal(tiered("pt", "runnerUp", 2), "Arsenal foi vice-campeão da primeira divisão inglesa 2 vezes.");
    assert.equal(tiered("pt", "third", 1), "Arsenal terminou em terceiro lugar na primeira divisão inglesa uma vez.");
    assert.equal(tiered("es", "titles", 14), "Arsenal ha sido campeón de la primera división inglesa 14 veces, la última en 2025/26.");
    assert.equal(tiered("es", "titles", 1), "Arsenal ha sido campeón de la primera división inglesa una vez, en 2025/26.");
    assert.equal(tiered("es", "runnerUp", 3), "Arsenal ha sido subcampeón de la primera división inglesa 3 veces.");
    assert.equal(tiered("es", "third", 1), "Arsenal ha terminado tercero en la primera división inglesa una vez.");
  });

  it("no em or en dash in any honours copy", () => {
    for (const locale of ["en", "pt", "es"] as const) {
      const text = JSON.stringify(messages(locale).Club.honours);
      assert.doesNotMatch(text, /[—–]/, locale);
    }
  });

  it("the three languages have the same honours messages", () => {
    const keys = (o: unknown, p = ""): string[] => (typeof o === "object" && o !== null ? Object.entries(o).flatMap(([k, x]) => keys(x, `${p}${k}.`)) : [p]);
    const en = keys(messages("en").Club.honours);
    assert.deepEqual(keys(messages("pt").Club.honours), en);
    assert.deepEqual(keys(messages("es").Club.honours), en);
  });
});

describe("the honours block's content on the club pages (issue #235)", () => {
  const view = (locale: SiteLocale, slug: string, id: number, name: string) => {
    const t = createTranslator({ locale, messages: messages(locale), namespace: "Club" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
    const honours = honoursFor(league(slug), { id, name });
    return honours && honoursView(honours, name, locale, t);
  };

  it("/en/premier-league/team/arsenal: top-flight wording with the count and last season from the data, a link to the Premier League's Past Winners, and the predecessor note", () => {
    const titles = dataTitles("premier-league", 359);
    const last = seasonLabel(titles.at(-1)!.season);
    const v = view("en", "premier-league", 359, "Arsenal")!;
    assert.equal(v.lead, `Arsenal have been English top-flight champions ${titles.length} times, most recently in ${last}.`);
    assert.doesNotMatch(v.lead, /Premier League/);
    assert.equal(v.rows[0]!.href, "/premier-league/past-winners");
    assert.equal(v.rows[0]!.name, "Premier League");
    assert.equal(v.rows[0]!.last, `Last title ${last}`);
    assert.match(v.rows[0]!.includes!, /^Incl\. .*Football League First Division/);
    assert.ok(v.rows.every((r) => r.href === `/${r.slug}/past-winners`));
    assert.equal(view("pt", "premier-league", 359, "Arsenal")!.lead, `Arsenal foi campeão da primeira divisão inglesa ${titles.length} vezes, a última em ${last}.`);
    assert.equal(view("es", "premier-league", 359, "Arsenal")!.lead, `Arsenal ha sido campeón de la primera división inglesa ${titles.length} veces, la última en ${last}.`);
    assert.match(view("pt", "premier-league", 359, "Arsenal")!.rows[0]!.includes!, /^Inclui a?s? ?.*Football League First Division/);
    assert.match(view("es", "premier-league", 359, "Arsenal")!.rows[0]!.includes!, /^Incluye .*Football League First Division/);
  });

  it("/en/championship club with only Football League Second Division titles (Birmingham City): second-tier wording", () => {
    const titles = dataTitles("championship", 392);
    const v = view("en", "premier-league", 392, "Birmingham City")!;
    assert.equal(v.lead, `Birmingham City have been English second-tier champions ${titles.length} times, most recently in ${seasonLabel(titles.at(-1)!.season)}.`);
    assert.equal(v.rows[0]!.href, "/championship/past-winners");
    assert.match(v.rows[0]!.includes!, /Football League Second Division/);
  });

  it("/pt/brasileirao/team/flamengo: the Brasileirão's Past Winners", () => {
    const v = view("pt", "brasileirao", 819, "Flamengo")!;
    assert.match(v.lead, /^Flamengo tem \d+ títulos do Brasileirão Série A, o último em \d{4}\.$/);
    assert.equal(v.rows[0]!.href, "/brasileirao/past-winners");
    assert.equal(v.rows[0]!.includes, null, "the Brasileirão's earlier competitions are its own titles");
  });

  it("/es/la-liga/team/real-madrid: La Liga's Past Winners", () => {
    const v = view("es", "la-liga", 86, "Real Madrid")!;
    assert.equal(v.lead, `Real Madrid suma ${dataTitles("la-liga", 86).length} títulos de La Liga, el último en ${seasonLabel(dataTitles("la-liga", 86).at(-1)!.season)}.`);
    assert.equal(v.rows[0]!.href, "/la-liga/past-winners");
    assert.equal(v.rows[0]!.includes, null, "La Liga has no predecessor");
  });

  it("an MLS club has no block", () => {
    assert.equal(view("en", "mls", 11690, "Inter Miami CF"), undefined);
  });
});
