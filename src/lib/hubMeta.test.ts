import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import { COMPETITIONS } from "../config/competitions.ts";
import { seasonsOf, type SiteLocale } from "../config/leagues.ts";
import { hubMeta, hubWording } from "./hubMeta.ts";

/** The longest a title may be with the layout's " | FootSimu", and a description (issue #182: the result snippet's). */
const TITLE_MAX = 70;
const DESCRIPTION_MAX = 155;
const SUFFIX = " | FootSimu";

const messages = (locale: SiteLocale) => JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
/** A season label as the page shows one: "2026/27" for August–May seasons, "2026" for a calendar year. */
const season = (competition: (typeof COMPETITIONS)[number]) => {
  const split = "kind" in competition && competition.kind === "cup" ? competition.espn.seasons === "split" : seasonsOf(competition as never) === "split";
  return split ? "2026/27" : "2026";
};
const all = (locale: SiteLocale) => {
  const t = createTranslator({ locale, messages: messages(locale), namespace: "Metadata" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
  return COMPETITIONS.map((c) => {
    const wording = hubWording("kind" in c && c.kind === "cup" ? { kind: "cup", cup: c } : { kind: "league", league: c as never });
    return { slug: c.slug, ...hubMeta(c, wording, locale, season(c), t) };
  });
};

describe("competition pages' titles and descriptions fit (issue #182)", () => {
  for (const locale of ["en", "pt", "es"] as const) {
    it(`${locale}: every page's title ≤ ${TITLE_MAX} with " | FootSimu", its description ≤ ${DESCRIPTION_MAX}`, () => {
      const over = all(locale).flatMap((m) => [
        ...((m.title + SUFFIX).length > TITLE_MAX ? [`${m.slug} title ${(m.title + SUFFIX).length}: ${m.title}`] : []),
        ...(m.description.length > DESCRIPTION_MAX ? [`${m.slug} description ${m.description.length}: ${m.description}`] : []),
      ]);
      assert.deepEqual(over, [], over.join("\n"));
    });
  }

  it("state pages describe their own knockout format in all three languages", () => {
    const directory = readFileSync(new URL("../../public/llms.txt", import.meta.url), "utf8");
    for (const locale of ["en", "pt", "es"] as const) {
      const descriptions = new Map(all(locale).map(m => [m.slug, m.description]));
      for (const league of COMPETITIONS.filter(c => "estadual" in c && c.estadual)) {
        assert.match(descriptions.get(league.slug)!, /knockouts|mata-mata|eliminatorias/i);
        assert.ok(directory.includes("(https://footsimu.com/" + locale + "/" + league.slug + ")"));
      }
    }
  });

  it("no name twice: brackets only hold another name of the competition (Carabao Cup, Campeonato Brasileiro)", () => {
    for (const locale of ["en", "pt", "es"] as const) {
      for (const m of all(locale)) {
        const inBrackets = /\(([^)]*)\)/.exec(m.description)?.[1];
        if (inBrackets) assert.ok(!m.description.slice(0, m.description.indexOf("(")).toLowerCase().includes(inBrackets.toLowerCase()), `${locale} ${m.slug}: ${m.description}`);
      }
    }
    const en = new Map(all("en").map((m) => [m.slug, m.description]));
    assert.match(en.get("efl-cup")!, /^EFL Cup Simulator \(Carabao Cup\) 2026\/27: /);
    assert.doesNotMatch(en.get("premier-league")!, /\(/);
    assert.match(new Map(all("pt").map((m) => [m.slug, m.description])).get("brasileirao")!, /^Simulador do Brasileirão \(Campeonato Brasileiro\) 2026: /);
  });

  it("Spanish: the Latin American leagues' and the Brasileirão's titles say calculadora, once; the others don't", () => {
    const es = new Map(all("es").map((m) => [m.slug, m.title]));
    for (const slug of ["colombia-primera-a", "ecuador-ligapro", "chile-primera-division", "paraguay-primera-division", "uruguay-primera-division", "peru-liga-1", "argentina-primera-division", "liga-mx", "brasileirao"]) {
      const title = es.get(slug);
      assert.ok(title, slug);
      assert.equal(title.match(/calculadora/gi)?.length, 1, `${slug}: ${title}`);
    }
    for (const slug of ["premier-league", "la-liga", "brasileirao-serie-b", "copa-libertadores", "copa-do-brasil"]) assert.doesNotMatch(es.get(slug)!, /calculadora/i, slug);
    for (const locale of ["en", "pt"] as const) for (const m of all(locale)) assert.doesNotMatch(m.title, /calculadora/i, `${locale} ${m.slug}`);
  });

  it("LATAM high-impression pages name the local competition and the season in the title, H1 and description", () => {
    const t = (locale: SiteLocale) => createTranslator({ locale, messages: messages(locale), namespace: "Metadata" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
    const copy = (slug: string, locale: SiteLocale, season: string) => {
      const c = COMPETITIONS.find((x) => x.slug === slug)!;
      const wording = hubWording("kind" in c && c.kind === "cup" ? { kind: "cup", cup: c } : { kind: "league", league: c as never });
      return hubMeta(c, wording, locale, season, t(locale));
    };
    const colombia = copy("colombia-primera-a", "es", "2026");
    assert.match(colombia.title, /Liga BetPlay/);
    assert.match(colombia.title, /2026/);
    assert.match(colombia.h1, /Liga BetPlay/);
    assert.match(colombia.description, /Liga BetPlay/);
    const peru = copy("peru-liga-1", "es", "2026");
    assert.match(peru.title, /Liga 1 Perú/);
    assert.match(peru.h1, /Liga 1 Perú/);
    const brasil = copy("copa-do-brasil", "pt", "2026");
    assert.match(brasil.title, /Simulador Copa do Brasil/);
    assert.match(brasil.h1, /Simulador Copa do Brasil/);
    assert.match(brasil.title, /2026/);
    const libEs = copy("copa-libertadores", "es", "2026");
    assert.match(libEs.title, /Copa Libertadores/);
    assert.match(libEs.h1, /Copa Libertadores/);
    const libPt = copy("copa-libertadores", "pt", "2026");
    assert.match(libPt.title, /Libertadores/);
    assert.match(libPt.h1, /Libertadores/);
    for (const locale of ["en", "pt", "es"] as const) {
      for (const slug of ["colombia-primera-a", "peru-liga-1", "copa-do-brasil", "copa-libertadores", "ecuador-ligapro", "liga-mx"]) {
        const m = copy(slug, locale, slug === "liga-mx" ? "2026/27" : "2026");
        assert.match(m.title, /2026/, `${locale} ${slug} title`);
        assert.ok(m.h1.length > 0, `${locale} ${slug} h1`);
        assert.ok((m.title + SUFFIX).length <= TITLE_MAX, `${locale} ${slug} title length ${(m.title + SUFFIX).length}: ${m.title}`);
        assert.ok(m.description.length <= DESCRIPTION_MAX, `${locale} ${slug} description`);
        assert.doesNotMatch(`${m.title} ${m.h1} ${m.description}`, /—/);
      }
    }
  });
});

describe("the other pages' titles and descriptions fit (issue #182)", () => {
  const tr = (locale: SiteLocale, ns: string) => createTranslator({ locale, messages: messages(locale), namespace: ns }) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const check = (label: string, title: string | undefined, description: string, titleMax = TITLE_MAX) => [
    ...(title !== undefined && (title + SUFFIX).length > titleMax ? [`${label} title ${(title + SUFFIX).length}: ${title}`] : []),
    ...(description.length > DESCRIPTION_MAX ? [`${label} description ${description.length}: ${description}`] : []),
  ];
  for (const locale of ["en", "pt", "es"] as const) {
    it(`${locale}: home, odds, Past Winners, My World (title ≤ 65), the quiz and club pages`, async () => {
      const { historySlugs } = await import("./winnersData.ts");
      const { getCompetitionBySlug } = await import("../config/competitions.ts");
      const { pastWinnersArticle } = await import("./winners.ts");
      const meta = tr(locale, "Metadata");
      const odds = tr(locale, "Odds");
      const pw = tr(locale, "PastWinners");
      const world = tr(locale, "World");
      const quiz = tr(locale, "Quiz");
      const club = tr(locale, "Club");
      const over = [
        ...check("home", meta("homeTitle"), meta("homeDescription", { count: COMPETITIONS.length })),
        ...check("odds hub", odds("hubTitle"), odds("hubDescription")),
        // A report with long values: long league names with the race their reports lead with, a long leader's name.
        ...([["Liga Profesional Argentina", "title"], ["Brasileirão Série B", "promotion"], ["Premier League", "title"]] as const).flatMap(([league, kind]) => {
          const values = { league, season: "2026/27", round: odds("round", { n: 38 }), leader: "Atlético Mineiro", race: odds(`race.${kind}`, { zone: "" }), leaderPct: "54%", topics: "", count: "10,000" };
          return [...check(`report ${league}`, undefined, odds("description", values)), ...check(`first report ${league}`, undefined, odds("descriptionFirst", values))];
        }),
        ...historySlugs().flatMap((slug) => {
          const found = getCompetitionBySlug(slug)!;
          const name = (found.kind === "cup" ? found.cup : found.league).name;
          const values = { league: name, article: pastWinnersArticle(name, locale), year: "1888" };
          // A cup's history (the Copa do Brasil) has its own description: winners and runners-up, no third place.
          return check(`past winners ${slug}`, pw("metaTitle", values), pw(found.kind === "cup" ? "metaDescriptionCup" : "metaDescription", values));
        }),
        ...check("my world", world("metaTitle"), world("metaDescription"), 65),
        ...check("quiz", quiz("metaTitle"), quiz("metaDescription")),
        // Club names and competition names can both be long.
        ...check("club", undefined, club("metaDescription", { club: "Brighton & Hove Albion", league: "Premier League", season: "2026/27", count: "10,000" })),
        ...check("club (long league name)", undefined, club("metaDescription", { club: "Brighton & Hove Albion", league: "Brasileirão Série B", season: "2026/27", count: "10,000" })),
      ];
      assert.deepEqual(over, [], over.join("\n"));
    });
  }

  it("the brand is FootSimu in every message but the About, Privacy and Contact pages' (Legal: not touched while the site is under AdSense review)", () => {
    for (const locale of ["en", "pt", "es"] as const) {
      const { Legal: _legal, ...rest } = messages(locale) as Record<string, unknown>;
      assert.doesNotMatch(JSON.stringify(rest), /Foot Simu/, locale);
    }
  });
});
