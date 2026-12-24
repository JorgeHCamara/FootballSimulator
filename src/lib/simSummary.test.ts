import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import { getLeagueBySlug, type SiteLocale } from "../config/leagues.ts";
import { getCupBySlug } from "../config/cups.ts";
import type { ClubOutlook, LeagueOutlook } from "./clubOutlook.ts";
import {
  continentalSummaryCopy,
  cupChampionId,
  cupSummaryCopy,
  datasetModified,
  leagueDatasetMeasures,
  leagueSummaryCopy,
  rankedBy,
  secondaryRace,
  simulationDatasetJsonLd,
  titleRace,
} from "./simSummary.ts";

const messages = (locale: SiteLocale) => JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
const seo = (locale: SiteLocale) => createTranslator({ locale, messages: messages(locale), namespace: "Seo" }) as unknown as (key: string, values?: Record<string, string | number>) => string;

const club = (id: number, name: string, title: number, extra: Partial<ClubOutlook> = {}): ClubOutlook =>
  ({
    team: { id, name, shortName: name, tla: name.slice(0, 3).toUpperCase() },
    ...extra,
    headline: [{ kind: "title", zone: "title", chance: title }, ...(extra.headline ?? [])],
  }) as ClubOutlook;

const outlook = (clubs: ClubOutlook[], iterations = 10_000): LeagueOutlook =>
  ({
    league: getLeagueBySlug("premier-league")!,
    season: "2026/27",
    iterations,
    complete: false,
    scope: "table",
    clubs: new Map(clubs.map((c) => [c.team.id, c])),
    order: clubs.map((c) => c.team.id),
    model: {} as LeagueOutlook["model"],
  }) as LeagueOutlook;

describe("simulation summary from real outlook numbers", () => {
  const teams = [
    { id: 1, name: "Arsenal", shortName: "Arsenal", tla: "ARS" },
    { id: 2, name: "Liverpool", shortName: "Liverpool", tla: "LIV" },
    { id: 3, name: "Burnley", shortName: "Burnley", tla: "BUR" },
  ];
  const live = outlook([
    club(1, "Arsenal", 0.42, { headline: [{ kind: "relegation", zone: "relegation", chance: 0 }] }),
    club(2, "Liverpool", 0.31, { headline: [{ kind: "relegation", zone: "relegation", chance: 0.01 }] }),
    club(3, "Burnley", 0.01, { headline: [{ kind: "relegation", zone: "relegation", chance: 0.55 }] }),
  ]);

  it("ranks the title race from the outlook, never from invented figures", () => {
    assert.deepEqual(
      titleRace(live, teams).map((c) => [c.name, c.chance]),
      [
        ["Arsenal", 0.42],
        ["Liverpool", 0.31],
        ["Burnley", 0.01],
      ],
    );
    assert.equal(secondaryRace(live, teams)?.kind, "relegation");
    assert.equal(secondaryRace(live, teams)?.clubs[0]?.name, "Burnley");
  });

  it("writes two sentences with the date, 10,000 runs and the real percentages", () => {
    for (const locale of ["en", "pt", "es"] as const) {
      const copy = leagueSummaryCopy({
        outlook: live,
        teams,
        leagueName: "Premier League",
        season: "2026/27",
        locale,
        dateIso: "2026-12-21T12:00:00.000Z",
        seasonDone: false,
        t: seo(locale),
      });
      assert.ok(copy, locale);
      assert.equal(copy!.sentences.length, 2);
      assert.match(copy!.text, /10[,.]000/);
      assert.match(copy!.text, /Arsenal/);
      assert.match(copy!.text, /42\s*%/);
      assert.match(copy!.text, /Burnley/);
      assert.match(copy!.text, /55\s*%/);
      assert.doesNotMatch(copy!.text, /—/);
    }
  });

  it("a finished season names the champion and the last outlook, without empty text", () => {
    const done = outlook([club(1, "Arsenal", 1), club(2, "Liverpool", 0), club(3, "Burnley", 0)]);
    const copy = leagueSummaryCopy({
      outlook: done,
      teams,
      leagueName: "Premier League",
      season: "2026/27",
      locale: "en",
      dateIso: "2026-05-24T18:00:00.000Z",
      seasonDone: true,
      t: seo("en"),
    });
    assert.ok(copy);
    assert.match(copy!.sentences[0]!, /Arsenal/);
    assert.match(copy!.text, /10,000/);
    assert.match(copy!.text, /100\s*%/);
  });

  it("a tournament outlook with no title chance cites the races it does have", () => {
    const annual = outlook([
      club(1, "Alianza Lima", 0, { headline: [{ kind: "continental", zone: "libertadores", chance: 0.71 }, { kind: "relegation", zone: "relegation", chance: 0 }] }),
      club(2, "Universitario", 0, { headline: [{ kind: "continental", zone: "libertadores", chance: 0.22 }, { kind: "relegation", zone: "relegation", chance: 0.01 }] }),
      club(3, "UTC", 0, { headline: [{ kind: "continental", zone: "libertadores", chance: 0 }, { kind: "relegation", zone: "relegation", chance: 0.64 }] }),
    ]);
    const copy = leagueSummaryCopy({
      outlook: annual,
      teams: [
        { id: 1, name: "Alianza Lima", shortName: "Alianza Lima", tla: "ALM" },
        { id: 2, name: "Universitario", shortName: "Universitario", tla: "UNI" },
        { id: 3, name: "UTC", shortName: "UTC", tla: "UTC" },
      ],
      leagueName: "Liga 1",
      season: "2026",
      locale: "es",
      dateIso: "2026-11-19T06:46:57.874Z",
      seasonDone: false,
      t: seo("es"),
    });
    assert.ok(copy);
    assert.match(copy!.text, /10\.000/);
    assert.match(copy!.text, /UTC/);
    assert.match(copy!.text, /64\s*%/);
    assert.match(copy!.text, /Alianza Lima/);
    assert.match(copy!.text, /71\s*%/);
    assert.match(copy!.text, /lidera/);

  it("when qualification is already certain, the summary says the places are held", () => {
    const locked = outlook([
      club(1, "Alianza Lima", 0, { headline: [{ kind: "continental", zone: "libertadores", chance: 1 }] }),
      club(2, "Universitario", 0, { headline: [{ kind: "continental", zone: "libertadores", chance: 1 }] }),
    ]);
    const copy = leagueSummaryCopy({
      outlook: locked,
      teams: [
        { id: 1, name: "Alianza Lima", shortName: "Alianza Lima", tla: "ALM" },
        { id: 2, name: "Universitario", shortName: "Universitario", tla: "UNI" },
      ],
      leagueName: "Liga 1",
      season: "2026",
      locale: "es",
      dateIso: "2026-11-19T06:46:57.874Z",
      seasonDone: false,
      t: seo("es"),
    });
    assert.match(copy!.text, /tienen aseguradas/);
    assert.doesNotMatch(copy!.text, /100\s*%/);
  });
    assert.doesNotMatch(copy!.text, /favorito al título/);
  });

  it("without a date the first sentence still cites the run count", () => {
    const copy = leagueSummaryCopy({
      outlook: live,
      teams,
      leagueName: "Premier League",
      season: "2026/27",
      locale: "en",
      seasonDone: false,
      t: seo("en"),
    });
    assert.match(copy!.sentences[0]!, /10,000 Monte Carlo simulations/);
    assert.doesNotMatch(copy!.sentences[0]!, /Updated/);
  });
});

describe("cup and continental summaries without invented chances", () => {
  it("a finished cup names the real winner from the final", () => {
    const cup = getCupBySlug("copa-do-brasil")!;
    const real = [
      {
        round: "final" as const,
        homeId: 1,
        awayId: 2,
        legs: [{ id: 9, matchday: 1, utcDate: "2026-12-06T20:00Z", homeId: 1, awayId: 2, result: { home: 2, away: 1 } }],
      },
    ];
    assert.equal(cupChampionId(cup, real), 1);
    const copy = cupSummaryCopy({
      cup,
      real,
      teams: [
        { id: 1, name: "Palmeiras", shortName: "Palmeiras", tla: "PAL" },
        { id: 2, name: "Grêmio", shortName: "Grêmio", tla: "GRE" },
      ],
      leagueName: "Copa do Brasil",
      season: "2026",
      locale: "pt",
      seasonDone: true,
      nextStart: { season: "2027", date: "6 de janeiro" },
      t: seo("pt"),
    });
    assert.ok(copy);
    assert.match(copy!.text, /Palmeiras/);
    assert.match(copy!.text, /2027/);
    assert.doesNotMatch(copy!.text, /10[,.]000/);
    assert.doesNotMatch(copy!.text, /%/);
  });

  it("an unfinished continental season cites games played, not a made-up favourite", () => {
    const copy = continentalSummaryCopy({
      data: { fixtures: [{ id: 1, matchday: 1, utcDate: "2026-04-01T20:00Z", homeId: 1, awayId: 2, result: { home: 1, away: 0 } }, { id: 2, matchday: 1, utcDate: "2026-04-02T20:00Z", homeId: 3, awayId: 4, result: null }] },
      teams: [],
      leagueName: "Copa Libertadores",
      season: "2026",
      locale: "es",
      seasonDone: false,
      t: seo("es"),
    });
    assert.match(copy!.text, /1 de 2/);
    assert.doesNotMatch(copy!.text, /%/);
  });
});

describe("Dataset JSON-LD", () => {
  it("uses FootSimu as creator, the real dateModified and the measured chances", () => {
    const live = outlook([
      club(1, "Arsenal", 0.4, { headline: [{ kind: "relegation", zone: "relegation", chance: 0 }] }),
      club(2, "Burnley", 0.01, { headline: [{ kind: "relegation", zone: "relegation", chance: 0.5 }] }),
    ]);
    const data = simulationDatasetJsonLd({
      name: "Premier League 2026/27 simulation dataset",
      description: "Live Monte Carlo simulation of Premier League 2026/27 from FootSimu.",
      url: "https://footsimu.com/en/premier-league",
      dateModified: "2026-12-21T12:00:00.000Z",
      keywords: ["Premier League", "FootSimu"],
      measures: leagueDatasetMeasures(live),
      inLanguage: "en",
    });
    assert.equal(data["@type"], "Dataset");
    assert.equal((data.creator as { name: string }).name, "FootSimu");
    assert.equal(data.dateModified, "2026-12-21T12:00:00.000Z");
    assert.deepEqual(data.keywords, ["Premier League", "FootSimu"]);
    assert.ok((data.variableMeasured as { name: string }[]).some((v) => v.name === "Title chance"));
    assert.ok((data.variableMeasured as { name: string }[]).some((v) => v.name === "Relegation chance"));
  });

  it("dateModified prefers the snapshot timestamp, else the last real result", () => {
    assert.equal(datasetModified("2026-11-05T12:00:00.000Z", []), "2026-11-05T12:00:00.000Z");
    const games = [{ utcDate: "2026-11-21T15:00:00Z", result: { home: 1, away: 0 } }];
    assert.equal(datasetModified(undefined, games, Date.parse("2026-11-22T00:00:00Z")), "2026-11-21T18:00:00.000Z");
    assert.equal(datasetModified(undefined, []), undefined);
  });
});

describe("rankedBy drops unnamed clubs", () => {
  it("never lists a club the page cannot name", () => {
    const live = outlook([club(1, "Arsenal", 0.5), club(99, "Ghost", 0.9)]);
    assert.deepEqual(
      rankedBy(live, (c) => c.headline.find((h) => h.kind === "title")?.chance, [{ id: 1, name: "Arsenal", shortName: "Arsenal", tla: "ARS" }]).map((c) => c.teamId),
      [1],
    );
  });
});
