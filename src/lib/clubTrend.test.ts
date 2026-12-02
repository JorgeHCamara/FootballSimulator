import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import { COMPETITIONS, type CompetitionConfig } from "../config/competitions.ts";
import { getLeagueByCode, type SiteLocale } from "../config/leagues.ts";
import type { Fixture } from "../engine/types.ts";
import type { HeadlineChance } from "./clubOutlook.ts";
import { percent } from "./clubText.ts";
import { biggestSwing, clubTrend, mainLine, nextGames, SWING_MIN } from "./clubTrend.ts";
import { relatedCompetitions } from "./competitionNow.ts";
import type { OddsSnapshot, TeamSnapshot } from "./snapshots.ts";

/** A snapshot after `round`, taken at noon on its day, with each club's chances. */
const snap = (round: number, teams: Record<number, Partial<TeamSnapshot["chances"]>>): OddsSnapshot => ({
  round,
  date: `2026-10-${String(round).padStart(2, "0")}`,
  asOf: `2026-10-${String(round).padStart(2, "0")}T23:00:00Z`,
  takenAt: `2026-10-${String(round + 1).padStart(2, "0")}T06:00:00Z`,
  played: round * 10,
  iterations: 10_000,
  scope: "table",
  teams: Object.fromEntries(Object.entries(teams).map(([id, chances]) => [id, { position: 1, points: 0, played: round, expectedPosition: 1, averagePoints: 0, chances }])),
});
const headline: HeadlineChance[] = [
  { kind: "title", zone: "title", chance: 0.3 },
  { kind: "continental", zone: "championsLeague", chance: 0.8 },
  { kind: "relegation", zone: "relegation", chance: 0 },
];
const ARSENAL = 1;
const CHELSEA = 2;
const game = (round: number, homeId: number, awayId: number, home: number, away: number): Fixture => ({ id: round * 100 + homeId, matchday: round, utcDate: `2026-10-${String(round).padStart(2, "0")}T15:00:00Z`, homeId, awayId, result: { home, away } });

describe("a club's season so far, from the odds snapshots (issue #181)", () => {
  const season = [
    snap(1, { [ARSENAL]: { title: 0.18, championsLeague: 0.6 }, [CHELSEA]: { title: 0.3, relegation: 0.01 } }),
    snap(2, { [ARSENAL]: { title: 0.2, championsLeague: 0.62 }, [CHELSEA]: { title: 0.28 } }),
    snap(3, { [ARSENAL]: { title: 0.31, championsLeague: 0.75 }, [CHELSEA]: { title: 0.2 } }),
  ];

  it("each headline chance the snapshots keep, round by round; a zone missing for the club is 0%", () => {
    const trend = clubTrend(season, ARSENAL, headline)!;
    assert.deepEqual(
      trend.map((l) => [l.zone, l.points.map((p) => [p.round, p.chance])]),
      [
        ["title", [[1, 0.18], [2, 0.2], [3, 0.31]]],
        ["championsLeague", [[1, 0.6], [2, 0.62], [3, 0.75]]],
        ["relegation", [[1, 0], [2, 0], [3, 0]]],
      ],
    );
    // The main chance: the line that rose highest (a Champions League place for a club at 75%).
    assert.equal(mainLine(trend).zone, "championsLeague");
  });

  it("a round the club isn't in (joined later) is left out; a zone no snapshot keeps (the MLS Cup's win) has no line", () => {
    const late = [snap(1, { [CHELSEA]: { title: 0.3 } }), ...season.slice(1)];
    assert.deepEqual(clubTrend(late, ARSENAL, headline)![0]!.points.map((p) => p.round), [2, 3]);
    assert.equal(clubTrend(season, ARSENAL, [{ kind: "playoffWin", zone: "playoffWin" as never, chance: 0.1, name: "MLS Cup" }]), null);
  });

  it("a new season (no snapshot yet, or one): no trend; a settled season keeps its trend", () => {
    assert.equal(clubTrend([], ARSENAL, headline), null);
    assert.equal(clubTrend(season.slice(0, 1), ARSENAL, headline), null);
    const settled = [...season, snap(4, { [ARSENAL]: { title: 1, championsLeague: 1 } })];
    assert.equal(clubTrend(settled, ARSENAL, headline)![0]!.points.at(-1)!.chance, 1);
  });

  it("the biggest swing: the round its main chance moved most, with its game (its last, when it played twice)", () => {
    const trend = clubTrend(season, ARSENAL, headline)!;
    const fixtures = [game(2, ARSENAL, 5, 1, 0), game(3, CHELSEA, ARSENAL, 1, 2), game(3, ARSENAL, 9, 0, 0)];
    const swing = biggestSwing(trend, season, ARSENAL, fixtures)!;
    assert.equal(swing.line.zone, "championsLeague");
    assert.deepEqual([swing.round, swing.from, swing.to], [3, 0.62, 0.75]);
    // Two games in that round: the later one by kick-off (same time here: the last listed after sorting).
    assert.ok(swing.game);
    assert.equal(swing.game!.result, swing.game!.goalsFor > swing.game!.goalsAgainst ? "win" : swing.game!.goalsFor < swing.game!.goalsAgainst ? "loss" : "draw");
    // No game in that round: other results moved it.
    const idle = biggestSwing(trend, season, ARSENAL, [game(2, ARSENAL, 5, 1, 0)])!;
    assert.equal(idle.game, undefined);
    // Nothing moved by SWING_MIN: no sentence.
    const flat = [snap(1, { [ARSENAL]: { title: 0.2 } }), snap(2, { [ARSENAL]: { title: 0.2 + SWING_MIN / 2 } })];
    assert.equal(biggestSwing(clubTrend(flat, ARSENAL, headline)!, flat, ARSENAL, []), undefined);
  });

  it("the swing sentence in EN, PT and ES, a win and a round without a game", () => {
    const messages = (locale: SiteLocale) => JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
    const expected: Record<SiteLocale, [string, string]> = {
      en: [
        "Their biggest swing came after Matchday 3: a 2–1 win away at Chelsea lifted their Champions League chance from 62% to 75%.",
        "Their biggest swing came after Matchday 3, a round they didn't play in: results elsewhere cut their relegation risk from 12% to 4%.",
      ],
      pt: [
        "A maior oscilação veio após a Rodada 3: a vitória por 2–1 fora de casa contra Chelsea elevou a chance de vaga na Champions League de 62% para 75%.",
        "A maior oscilação veio após a Rodada 3, numa rodada em que o clube não jogou: os outros resultados reduziram o risco de rebaixamento de 12% para 4%.",
      ],
      es: [
        "Su mayor oscilación llegó tras la Jornada 3: la victoria por 2–1 a domicilio ante Chelsea subió la probabilidad de jugar la Champions League del 62 % al 75 %.",
        "Su mayor oscilación llegó tras la Jornada 3, una jornada en la que no jugó: los demás resultados bajaron el riesgo de descenso del 12 % al 4 %.",
      ],
    };
    for (const locale of ["en", "pt", "es"] as const) {
      const m = messages(locale);
      const t = createTranslator({ locale, messages: m, namespace: "Club" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
      const tz = createTranslator({ locale, messages: m, namespace: "Zones" }) as unknown as (key: string) => string;
      const odds = createTranslator({ locale, messages: m, namespace: "Odds" }) as unknown as (key: string, values?: Record<string, number>) => string;
      const won = t("swingGame", { round: odds("round", { n: 3 }), result: "win", score: "2–1", venue: "away", opponent: "Chelsea", direction: "up", chance: t("swingChance", { kind: "continental", zone: tz("championsLeague"), name: "" }), from: percent(0.62, locale), to: percent(0.75, locale) });
      const idle = t("swingIdle", { round: odds("round", { n: 3 }), direction: "down", chance: t("swingChance", { kind: "relegation", zone: tz("relegation"), name: "" }), from: percent(0.12, locale), to: percent(0.04, locale) });
      assert.deepEqual([won, idle].map((x) => x.replace(/ /g, " ")), expected[locale], locale);
    }
  });

  it("MLS's 1st–7th line: 'Direct to Round One' in the legend and the swing, never 'play-offs' (a wild card plays them too)", () => {
    const messages = (locale: SiteLocale) => JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
    const expected: Record<SiteLocale, [string, string]> = {
      en: ["Direct to Round One", "chance of going straight into Round One"],
      pt: ["Direto à primeira fase", "a chance de ir direto à primeira fase"],
      es: ["Directo a la primera ronda", "la probabilidad de ir directo a la primera ronda"],
    };
    for (const locale of ["en", "pt", "es"] as const) {
      const m = messages(locale);
      const t = createTranslator({ locale, messages: m, namespace: "Club" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
      const tz = createTranslator({ locale, messages: m, namespace: "Zones" }) as unknown as (key: string) => string;
      const odds = createTranslator({ locale, messages: m, namespace: "Odds" }) as unknown as (key: string, values?: Record<string, number>) => string;
      // As the club page labels the line (its zone, "playoffs", is MLS's 1st–7th).
      const legend = tz("playoffs");
      const chance = t("swingChance", { kind: "direct", zone: legend, name: "" });
      assert.deepEqual([legend, chance], expected[locale], locale);
      const swing = t("swingGame", { round: odds("round", { n: 20 }), result: "win", score: "1–0", venue: "home", opponent: "Granite Ridge United", direction: "up", chance, from: "10%", to: "19%" });
      for (const text of [legend, swing]) assert.doesNotMatch(text, /play-?offs?/i, `${locale}: ${text}`);
    }
  });

  it("the next three games still to play, soonest first", () => {
    const fixtures: Fixture[] = [
      { id: 1, matchday: 1, utcDate: "2026-10-01T15:00:00Z", homeId: ARSENAL, awayId: 3, result: { home: 1, away: 0 } },
      { id: 4, matchday: 4, utcDate: "2026-10-22T15:00:00Z", homeId: 4, awayId: ARSENAL, result: null },
      { id: 2, matchday: 2, utcDate: "2026-10-08T15:00:00Z", homeId: ARSENAL, awayId: 5, result: null },
      { id: 3, matchday: 3, utcDate: "2026-10-15T15:00:00Z", homeId: 6, awayId: 7, result: null },
      { id: 5, matchday: 5, utcDate: "2026-10-29T15:00:00Z", homeId: ARSENAL, awayId: 8, result: null },
      { id: 6, matchday: 6, utcDate: "2026-11-05T15:00:00Z", homeId: 9, awayId: ARSENAL, result: null },
    ];
    assert.deepEqual(nextGames(fixtures, ARSENAL).map((f) => f.id), [2, 4, 5]);
  });

  it("More in {country}: the country's other competitions and the continental ones its places lead to", () => {
    const names = (code: string) => {
      const related = relatedCompetitions(getLeagueByCode(code as never)! as never, COMPETITIONS as never) as { country: CompetitionConfig[]; continental: CompetitionConfig[] };
      return [...related.country, ...related.continental].map((c): string => c.code);
    };
    const pl = names("PL");
    for (const code of ["FAC", "EFC", "UCL"]) assert.ok(pl.includes(code), `PL: ${code} (${pl.join(", ")})`);
    assert.ok(!pl.includes("PL"), "not itself");
    const bsa = names("BSA");
    for (const code of ["BSB", "CDB", "LIB"]) assert.ok(bsa.includes(code), `BSA: ${code} (${bsa.join(", ")})`);
  });
});
