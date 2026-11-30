import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { COMPETITIONS } from "../config/competitions.ts";
import { getLeagueByCode, HOME_LEAGUES } from "../config/leagues.ts";
import { createRng } from "../engine/rng.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { leagueOutlook } from "./clubOutlook.ts";
import { withClubPages } from "./clubs.ts";
import { crestLoader, isEspnCrest } from "./crestImage.ts";
import { tabOf } from "./homeAnchors.ts";
import {
  chipCompetitions,
  competitionRegions,
  firstNextUp,
  heroLeagues,
  heroTab,
  matchesQuery,
  moverRows,
  nextGames,
  NEXT_GAMES,
  oddsCard,
  reportLeagues,
  searchText,
  simPack,
  type LeagueLoad,
} from "./homeHub.ts";
import { cardSearch, foldText, searchExtra } from "./competitionSearch.ts";
import { finalTable, packFixtures, packModel, playRest, simOrder, type SimPack } from "./homeSim.ts";
import type { LeagueData } from "./leagueData.ts";
import type { OddsReport } from "./oddsReports.ts";

const load = (code: "PL" | "PD" | "BSA", file: string, season: string): LeagueData => {
  const league = getLeagueByCode(code)!;
  const snap = JSON.parse(readFileSync(new URL(`./testdata/${file}.json`, import.meta.url), "utf8")) as { teams: Team[]; fixtures: Fixture[] };
  return { teams: withClubPages(league, snap.teams), fixtures: snap.fixtures, season, seasonKey: `${code}:${season.slice(0, 4)}`, seasonYear: Number(season.slice(0, 4)), source: "live" };
};
const pl = getLeagueByCode("PL")!;
const plData = load("PL", "pl-2026-27-md9", "2026/27");
const plOutlook = leagueOutlook(pl, plData, 500)!;
const plLoad: LeagueLoad = { league: pl, data: plData, outlook: plOutlook };
const left = plData.fixtures.filter((f) => !f.result);
const firstLeft = [...left].sort((a, b) => a.utcDate.localeCompare(b.utcDate))[0]!;

describe("home hub: the hero card's tabs", () => {
  it("the language's featured league first, then the other two in order", () => {
    assert.deepEqual(
      heroLeagues("en").map((l) => l.code),
      ["PL", "PD", "BSA"],
    );
    assert.deepEqual(
      heroLeagues("pt").map((l) => l.code),
      ["BSA", "PL", "PD"],
    );
    assert.deepEqual(
      heroLeagues("es").map((l) => l.code),
      ["PD", "PL", "BSA"],
    );
  });

  it("a live tab: seven rows, the round it's after and the pack to simulate", () => {
    const tab = heroTab(plLoad, Date.parse(firstLeft.utcDate) + 86_400_000 * 2);
    assert.equal(tab.card?.kind, "live");
    assert.equal(tab.card?.rows.length, 7);
    assert.equal(tab.round, 9, "the test data is after matchday 9");
    assert.ok(tab.sim);
    // Nothing loaded: last season's table, nothing to simulate.
    const empty = heroTab({ league: pl, outlook: null });
    assert.equal(empty.card?.kind, "lastSeason");
    assert.equal(empty.sim, undefined);
    assert.equal(empty.round, undefined);
  });
});

describe("home hub: simulate the rest of the season", () => {
  const pack = simPack(pl, plData, plOutlook)!;

  it("packs every club in table order with its row and rating, and every game left as two places", () => {
    assert.equal(pack.teams.length, 20);
    assert.deepEqual(
      pack.teams.map((t) => t[0]),
      plOutlook.order,
    );
    assert.equal(pack.games.length, left.length * 2);
    assert.ok(pack.games.every((i) => Number.isInteger(i) && i >= 0 && i < 20));
    const arsenal = pack.teams.find((t) => t[0] === 359)!;
    const row = plOutlook.clubs.get(359)!.row;
    assert.deepEqual(arsenal.slice(4, 9), [row.played, row.won, row.goalDifference, row.goalsFor, row.points]);
    assert.ok(Math.abs(arsenal[9] - plOutlook.model.strengths.get(359)!.attack) < 1e-4);
    // Small: a few kilobytes in the page.
    assert.ok(JSON.stringify(pack).length < 6000, String(JSON.stringify(pack).length));
    assert.deepEqual(pack.order, simOrder(pl.tiebreakers));
    // The model the engine gets back is the outlook's.
    const model = packModel(pack);
    assert.equal(model.strengths.size, 20);
    assert.ok(Math.abs(model.avgHomeGoals - plOutlook.model.avgHomeGoals) < 1e-4);
  });

  it("plays every game left once: a full season for every club, the same with the same seed", () => {
    const table = playRest(pack, createRng(7));
    assert.equal(table.length, 20);
    assert.deepEqual(
      table.map((r) => r.position),
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    assert.ok(table.every((r) => r.played === 38), "38 games each");
    for (const r of table) assert.ok(r.points >= plOutlook.clubs.get(r.id)!.row.points, "points only go up");
    assert.ok(table.every((r, i) => i === 0 || table[i - 1]!.points >= r.points), "sorted by points");
    assert.deepEqual(playRest(pack, createRng(7)), table, "reproducible from its seed");
  });

  it("ties: the league's tiebreakers the totals can apply, then the table's order now", () => {
    assert.deepEqual(simOrder(["points", "headToHeadPoints", "goalDifference", "goalsFor"]), ["goalDifference", "goalsFor"]);
    const tiny: SimPack = {
      avgHome: 1.5,
      avgAway: 1.2,
      rho: 0,
      teams: [
        [1, "A", "AAA", "", 1, 1, 1, 1, 3, 1, 1, 1],
        [2, "B", "BBB", "", 1, 0, -1, 0, 0, 1, 1, 1],
        [3, "C", "CCC", "", 1, 1, 2, 3, 3, 1, 1, 1],
      ],
      games: [1, 0],
      order: ["goalDifference"],
    };
    const fixtures = packFixtures(tiny);
    assert.deepEqual(
      fixtures.map((f) => [f.homeId, f.awayId]),
      [[2, 1]],
    );
    // B beats A 3–0: all three on 3 points; B and C level on goal difference (+2), A −2. B was above C in the table: it stays above.
    const table = finalTable(tiny, fixtures, { [fixtures[0]!.id]: { home: 3, away: 0 } });
    assert.deepEqual(
      table.map((r) => [r.id, r.points, r.goalDifference, r.played]),
      [
        [2, 3, 2, 2],
        [3, 3, 2, 1],
        [1, 3, -2, 2],
      ],
    );
    // B beats A 2–0 instead: C's goal difference (+2) is better than B's (0), so C goes first.
    const byGoals = finalTable({ ...tiny, order: ["goalDifference", "goalsFor"] }, fixtures, { [fixtures[0]!.id]: { home: 2, away: 0 } });
    assert.deepEqual(
      byGoals.map((r) => r.id),
      [3, 2, 1],
    );
  });

  it("nothing to pack once the season is over, or for leagues the pack can't play", () => {
    const over: LeagueData = { ...plData, fixtures: plData.fixtures.map((f) => ({ ...f, result: f.result ?? { home: 1, away: 1 } })) };
    assert.equal(simPack(pl, over, leagueOutlook(pl, over, 100)!), undefined);
    assert.equal(simPack({ ...pl, playoff: {} as never }, plData, plOutlook), undefined);
  });
});

describe("home hub: next up", () => {
  const now = Date.parse(firstLeft.utcDate) - 3_600_000;

  it("the next games not yet kicked off, soonest first, with the match page's chances and address", () => {
    const next = nextGames(plLoad, now)!;
    assert.equal(next.league.code, "PL");
    assert.equal(next.games.length, NEXT_GAMES);
    assert.equal(next.round, firstLeft.matchday);
    const kickoffs = next.games.map((g) => g.kickoff);
    assert.deepEqual(kickoffs, [...kickoffs].sort());
    assert.ok(kickoffs.every((k) => Date.parse(k) > now));
    for (const g of next.games) {
      assert.ok(Math.abs(g.odds.home + g.odds.draw + g.odds.away - 1) < 1e-9, "home, draw and away add up");
      assert.ok(g.xg.home > 0 && g.xg.away > 0);
      assert.match(g.href!, new RegExp(`^/premier-league/match/${g.home.slug}-vs-${g.away.slug}-\\d{4}-\\d{2}-\\d{2}$`));
    }
  });

  it("an off-season league gives none, and the next league with games stands in; none anywhere hides the section", () => {
    const later = Date.parse(plData.fixtures.map((f) => f.utcDate).sort().at(-1)!) + 1;
    assert.equal(nextGames(plLoad, later), undefined);
    assert.equal(nextGames({ league: pl, outlook: null }, now), undefined);
    const pd = getLeagueByCode("PD")!;
    const pdData = load("PD", "la-liga-2026-27", "2026/27");
    const pdLoad: LeagueLoad = { league: pd, data: pdData, outlook: leagueOutlook(pd, pdData, 200)! };
    const pdNow = Date.parse(pdData.fixtures.filter((f) => !f.result).map((f) => f.utcDate).sort()[0]!) - 1;
    const fallback = firstNextUp([{ league: pl, outlook: null }, pdLoad], pdNow);
    assert.equal(fallback?.league.code, "PD");
    assert.equal(firstNextUp([{ league: pl, outlook: null }], now), undefined);
  });
});

/** A report with these changes (the parts the movers and the leader read). */
const report = (rows: { teamId: number; title?: [number, number]; relegation?: [number, number] }[]): OddsReport =>
  ({
    league: pl,
    snapshot: { round: 12, date: "2026-11-29" },
    previous: { round: 11 },
    modelChange: false,
    categories: [
      { kind: "title", zone: "title" },
      { kind: "relegation", zone: "relegation" },
    ],
    lead: { kind: "title", zone: "title" },
    rows: rows.map((r, i) => ({
      teamId: r.teamId,
      position: i + 1,
      points: 0,
      played: 12,
      expectedPosition: i + 1,
      values: Object.fromEntries(
        (["title", "relegation"] as const).flatMap((k) => {
          const v = r[k];
          return v ? [[k, { teamId: r.teamId, before: v[0], now: v[1], delta: Math.round(v[1] * 100) - Math.round(v[0] * 100) }]] : [];
        }),
      ),
    })),
  }) as unknown as OddsReport;

describe("home hub: biggest movers", () => {
  it("the four biggest moves, one per club, coloured by whether they're good for it", () => {
    const rows = moverRows(
      report([
        { teamId: 1, title: [0.5, 0.71] },
        { teamId: 2, title: [0.2, 0.11] },
        { teamId: 3, relegation: [0.24, 0.11] },
        { teamId: 4, relegation: [0.28, 0.4] },
        { teamId: 5, title: [0.01, 0.02], relegation: [0.5, 0.48] },
      ]),
    );
    assert.deepEqual(
      rows.map((r) => [r.teamId, r.category.kind, r.delta, r.good]),
      [
        [1, "title", 21, true],
        [3, "relegation", -13, true],
        [4, "relegation", 12, false],
        [2, "title", -9, false],
      ],
    );
  });

  it("none for the season's first report", () => {
    const first = { ...report([{ teamId: 1, title: [0.5, 0.7] }]), previous: undefined };
    assert.deepEqual(moverRows(first as OddsReport), []);
  });
});

describe("home hub: latest odds across the world", () => {
  it("every league with reports, the home page's leagues first", () => {
    const leagues = reportLeagues();
    assert.equal(leagues.length, 34, "the 34 leagues with snapshots");
    assert.deepEqual(
      leagues.slice(0, HOME_LEAGUES.length).map((l) => l.code),
      [...HOME_LEAGUES],
    );
    assert.ok(leagues.every((l) => !l.continental && !l.firstParty));
  });

  it("a card: the leader of the race the report follows, its chance, the round and its day", () => {
    const arsenal = plData.teams.find((t) => t.id === 359)!;
    const r = report([
      { teamId: 2, title: [0.2, 0.11] },
      { teamId: 359, title: [0.6, 0.71] },
    ]);
    const card = oddsCard({ league: pl, report: r, teams: new Map([[359, arsenal]]) })!;
    assert.equal(card.team, arsenal);
    assert.equal(card.chance, 0.71);
    assert.deepEqual([card.round, card.date, card.category.kind], [12, "2026-11-29", "title"]);
  });
});

describe("home hub: every competition", () => {
  it("by region: Europe, the Americas and Asia's leagues, then the cups and continental competitions, each once", () => {
    const regions = competitionRegions();
    assert.deepEqual(
      regions.map((r) => [r.region, r.competitions.length]),
      [
        ["Europe", 20],
        ["South America", 12],
        ["North America", 2],
        ["Asia", 2],
        ["cups", 13],
      ],
    );
    assert.equal(regions.reduce((n, r) => n + r.competitions.length, 0), COMPETITIONS.length);
    assert.equal(regions[0]!.competitions[0]!.code, "PL", "top divisions first, in config order");
    assert.ok(regions.at(-1)!.competitions.some((c) => c.code === "UCL") && regions.at(-1)!.competitions.some((c) => c.code === "FAC"));
  });

  it("the filter: names, what people also call them and their simulators, without accents or case", () => {
    const text = (code: string, locale: "en" | "pt" | "es" = "en") => searchText(COMPETITIONS.find((c) => c.code === code)!, locale);
    assert.ok(matchesQuery(text("BSA"), "brasileirao"));
    assert.ok(matchesQuery(text("BSA"), "Brasileirão série a"));
    assert.ok(matchesQuery(text("FAC"), "emirates"), "the FA Cup's sponsor name");
    assert.ok(matchesQuery(text("FAC", "pt"), "copa da inglaterra"));
    assert.ok(!matchesQuery(text("PL"), "liga"));
    assert.ok(matchesQuery(text("PL"), ""), "an empty filter shows everything");
    const hits = COMPETITIONS.filter((c) => matchesQuery(searchText(c, "en"), "bundesliga")).map((c) => c.code);
    assert.deepEqual(hits.sort(), ["ABL", "BL1", "BL2"]);
  });

  it("a card's search text, put back together in the browser from its names and the other words, is searchText's", () => {
    const words = (text: string) => text.split(" ").sort();
    for (const locale of ["en", "pt", "es"] as const) {
      for (const c of COMPETITIONS) {
        const extra = searchExtra(c, locale);
        assert.deepEqual(words(cardSearch(c.name, c.simulatorName[locale], extra)), words(searchText(c, locale)), `${c.code} ${locale}`);
        // Only what the two names don't already say.
        for (const w of extra.split(" ").filter(Boolean)) assert.ok(!foldText(`${c.name} ${c.simulatorName[locale]}`).split(/\s+/).includes(w), `${c.code} ${locale}: ${w}`);
      }
    }
    assert.equal(searchExtra(COMPETITIONS.find((c) => c.code === "PL")!, "en"), "", "the Premier League: its names say it all");
  });

  it("the chips: the featured league first, the home page's leagues, the Champions League and the Liga Profesional, once each", () => {
    const en = chipCompetitions("en").map((c) => c.code);
    assert.equal(en[0], "PL");
    assert.deepEqual(en.slice(-2), ["UCL", "ARG"]);
    assert.equal(new Set(en).size, en.length);
    assert.equal(chipCompetitions("pt")[0]!.code, "BSA");
    assert.equal(chipCompetitions("es")[0]!.code, "PD");
  });
});

describe("home hub: the tab bar and the crests", () => {
  it("each page's tab", () => {
    assert.equal(tabOf("/"), "home");
    assert.equal(tabOf("/premier-league"), "leagues");
    assert.equal(tabOf("/fa-cup"), "leagues");
    assert.equal(tabOf("/premier-league/team/arsenal"), "leagues");
    assert.equal(tabOf("/odds"), "odds");
    assert.equal(tabOf("/premier-league/odds"), "odds");
    assert.equal(tabOf("/premier-league/odds/matchday-12"), "odds");
    assert.equal(tabOf("/my-world"), "myWorld");
    assert.equal(tabOf("/quiz"), "quiz");
    assert.equal(tabOf("/about"), undefined);
    assert.equal(tabOf("/privacy"), undefined);
  });

  it("ESPN's crests come from ESPN's resizer at the size asked; the site's own crests as they are", () => {
    const espn = "https://a.espncdn.com/i/teamlogos/soccer/500/359.png";
    assert.ok(isEspnCrest(espn));
    assert.equal(crestLoader({ src: espn, width: 48 }), "https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/359.png&w=48&h=48");
    assert.equal(crestLoader({ src: "/crests/168.png", width: 48 }), "/crests/168.png");
    assert.ok(!isEspnCrest("https://crests.football-data.org/57.png"));
    assert.ok(!isEspnCrest("https://a.espncdn.com/i/teamlogos/soccer/500/359.png?x=1"));
  });
});
