import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import { COMPETITIONS } from "../config/competitions.ts";
import { CUPS } from "../config/cups.ts";
import { getLeagueByCode } from "../config/leagues.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { cupNow, cupNowLines, leagueNow, leagueNowLines, nowFaq, relatedCompetitions, type NowFormat } from "./competitionNow.ts";
import type { OddsSnapshot } from "./snapshots.ts";

const messages = (lang: string) => JSON.parse(readFileSync(new URL(`../../messages/${lang}.json`, import.meta.url), "utf8"));
const t = (lang = "en") => createTranslator({ locale: lang, messages: messages(lang), namespace: "Now" }) as never as (k: string, v?: Record<string, string | number>) => string;

const pl = getLeagueByCode("PL")!;
const teams: Team[] = Array.from({ length: 4 }, (_, i) => ({ id: i + 1, name: `Club ${i + 1}`, shortName: `C${i + 1}`, tla: `C${i + 1}` }));
let id = 0;
const game = (matchday: number, homeId: number, awayId: number, result?: [number, number]): Fixture => ({
  id: ++id,
  matchday,
  utcDate: `2026-09-${String(matchday).padStart(2, "0")}T15:00:00Z`,
  homeId,
  awayId,
  result: result ? { home: result[0], away: result[1] } : null,
});
// Club 1 wins twice, club 2 once; matchday 3 to play.
const fixtures = [game(1, 1, 2, [2, 0]), game(1, 3, 4, [1, 1]), game(2, 1, 3, [1, 0]), game(2, 2, 4, [3, 1]), game(3, 1, 4), game(3, 2, 3)];
const f: NowFormat = { name: (x) => teams.find((tm) => tm.id === x)?.name ?? "", ordinal: (n) => `${n}th`, percent: (p) => `${Math.round(p * 100)}%`, number: (n) => n.toLocaleString("en") };
const snapshot = {
  round: 2,
  iterations: 10000,
  teams: { "1": { chances: { title: 0.62, relegation: 0 } }, "2": { chances: { title: 0.3, relegation: 0.05 } }, "4": { chances: { title: 0, relegation: 0.4 } } },
} as unknown as OddsSnapshot;
const league = { ...pl, zones: [{ kind: "relegation" as const, from: 4, to: 4 }], groups: undefined, split: undefined };

describe("a league right now", () => {
  const now = leagueNow({ league, teams, fixtures, snapshot })!;

  it("the numbers are the source's: games, the top three and their points, the relegation place, the next round", () => {
    assert.equal(now.played, 4);
    assert.equal(now.total, 6);
    assert.deepEqual(
      now.top!.map((r) => [r.teamId, r.points, r.played]),
      [
        [1, 6, 2],
        [2, 3, 2],
        [3, 1, 2],
      ],
    );
    assert.deepEqual(now.top![0]!.form, ["W", "W"]);
    assert.deepEqual(now.relegationZone, { from: 4, to: 4, teamIds: [4] });
    assert.equal(now.next!.matchday, 3);
    assert.equal(now.next!.games, 2);
    // The games by the sum of their clubs' places (1st v 4th and 2nd v 3rd level: the earlier listed first).
    assert.deepEqual(now.next!.key[0], { homeId: 1, awayId: 4 });
    assert.deepEqual(now.odds!.title, [
      { teamId: 1, chance: 0.62 },
      { teamId: 2, chance: 0.3 },
    ]);
    assert.deepEqual(now.odds!.relegation, [
      { teamId: 4, chance: 0.4 },
      { teamId: 2, chance: 0.05 },
    ]);
  });

  it("its lines say exactly those numbers", () => {
    const lines = leagueNowLines(now, t(), f);
    assert.deepEqual(lines, [
      "Top three: Club 1 (6 pts), Club 2 (3 pts), Club 3 (1 pts).",
      "Club 1's last 2 games: 2 won, 0 drawn, 0 lost.",
      "4 of 6 league games played, 2 left.",
      "Matchday 3: 2 games to play.",
      "The biggest by the table: Club 1 v Club 4, Club 2 v Club 3.",
      "In the relegation places now (4th to 4th): Club 4.",
      "Title chances after Matchday 2 (10,000 simulated seasons): Club 1 62%, Club 2 30%.",
      "Most at risk of relegation: Club 4 40%, Club 2 5%.",
    ]);
  });

  it("lines without their data are left out: no games played, no snapshot, a finished season", () => {
    const fresh = leagueNow({ league, teams, fixtures: fixtures.map((x) => ({ ...x, result: null })) })!;
    assert.equal(fresh.top, undefined);
    assert.equal(fresh.odds, undefined);
    assert.deepEqual(leagueNowLines(fresh, t(), f), ["0 of 6 league games played, 6 left.", "Matchday 1: 2 games to play."]);
    const done = leagueNow({ league, teams, fixtures: fixtures.map((x) => ({ ...x, result: x.result ?? { home: 0, away: 0 } })) })!;
    assert.equal(done.next, undefined);
    assert.equal(leagueNow({ league, teams, fixtures: [] }), undefined);
  });

  it("separate tables: each one's leader, no single top three", () => {
    const mls = { ...league, groups: [{ id: "East" }, { id: "West" }] } as never;
    const now2 = leagueNow({ league: mls, teams, fixtures, groups: [{ id: "East", teamIds: [1, 3] }, { id: "West", teamIds: [2, 4] }] })!;
    assert.equal(now2.top, undefined);
    // Each table counts its own clubs' games: 1 beat 3, 2 beat 4.
    assert.deepEqual(now2.groupLeaders, [
      { group: "East", teamId: 1, points: 3 },
      { group: "West", teamId: 2, points: 3 },
    ]);
  });

  it("the FAQ answers from the same data, in every language", () => {
    for (const lang of ["en", "pt", "es"]) {
      const items = nowFaq({ league: now }, { competition: "Premier League", season: "2026/27" }, t(lang), f, (k) => k);
      assert.equal(items.length, 3, lang);
      assert.ok(items[0]!.a.includes("Club 1") && items[0]!.a.includes("62%"), items[0]!.a);
      assert.ok(items[1]!.a.includes("2") && items[1]!.a.includes("6"), items[1]!.a);
      assert.ok(items[2]!.a.includes("Club 4"), items[2]!.a);
    }
    const en = nowFaq({ league: now }, { competition: "Premier League", season: "2026/27" }, t(), f, (k) => k);
    assert.deepEqual(en[0], { q: "Who is favourite to win the Premier League 2026/27?", a: "Club 1, with a 62% title chance after Matchday 2, from 10,000 simulated seasons." });
    assert.deepEqual(en[1], { q: "How many games are left in the Premier League 2026/27?", a: "2 of 6 league games are left; 4 have been played." });
  });
});

describe("a cup right now", () => {
  const fa = CUPS.find((c) => c.code === "FAC")!;
  const tie = (round: string, played: boolean) => ({ round, homeId: 1, awayId: 2, legs: [{ ...game(1, 1, 2, played ? [1, 0] : undefined) }] });

  it("its latest drawn round, the ties decided, the next round not yet drawn", () => {
    const now = cupNow(fa, [tie("firstRound", true), tie("secondRound", true), tie("secondRound", false)] as never)!;
    assert.deepEqual(now, { round: "secondRound", ties: 2, played: 1, next: { round: "thirdRound", drawn: false } });
    assert.deepEqual(cupNowLines(now, t(), (k) => (k === "secondRound" ? "Second Round" : "Third Round")), ["Second Round: 1 of 2 ties decided.", "Next: the Third Round, not drawn yet."]);
    assert.equal(cupNow(fa, []), undefined);
  });
});

describe("related competitions, from the config", () => {
  it("the Premier League: England's other leagues and cups, and the European competitions its places lead to", () => {
    const r = relatedCompetitions(getLeagueByCode("PL")! as never, COMPETITIONS as never) as { country: { code: string }[]; continental: { code: string }[]; feeders: unknown[] };
    for (const code of ["ELC", "FAC", "EFC"]) assert.ok(r.country.some((c) => c.code === code), code);
    assert.deepEqual(r.continental.map((c) => c.code).sort(), ["UCL", "UECL", "UEL"]);
    assert.deepEqual(r.feeders, []);
  });
  it("the Libertadores: the leagues whose places lead to it, no country list", () => {
    const r = relatedCompetitions(getLeagueByCode("LIB")! as never, COMPETITIONS as never) as { country: unknown[]; feeders: { code: string }[] };
    assert.deepEqual(r.country, []);
    assert.ok(r.feeders.some((c) => c.code === "BSA"));
  });
});
