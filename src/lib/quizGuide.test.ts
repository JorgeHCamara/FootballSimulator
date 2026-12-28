import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import { getLeagueBySlug } from "../config/leagues.ts";
import { HISTORY, HISTORY_LEAGUES, type HistoryFile } from "./history.ts";
import { dailyQuiz, type LiveCandidate } from "./quiz.ts";
import { archiveStats, featuredArchives, PAST_WINNERS_SLUGS, quizCompetitions } from "./quizGuide.ts";
import { historySlugs } from "./winnersData.ts";

const LOCALES = ["en", "pt", "es"] as const;
const messages = (locale: string) => JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
const days = (from: string, count: number) => Array.from({ length: count }, (_, i) => new Date(Date.parse(`${from}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));

/** Live chances for every quiz league, so a day has its live questions. */
const LIVE: LiveCandidate[] = HISTORY_LEAGUES.flatMap((league, n) => {
  const clubs = (chances: number[]) => chances.map((chance, i) => ({ id: n * 100 + i, name: `${league} Live ${i}`, chance }));
  return [
    { league, topic: { kind: "title" as const }, clubs: clubs([0.6, 0.3, 0.08, 0.02]) },
    { league, topic: { kind: "relegation" as const }, clubs: clubs([0.01, 0.2, 0.5, 0.8]) },
  ];
});

describe("the quiz guide (issue #377)", () => {
  it("lists exactly the leagues with a Past Winners file", () => {
    const leagues = historySlugs().filter((slug) => getLeagueBySlug(slug));
    assert.deepEqual([...PAST_WINNERS_SLUGS].sort(), leagues.sort());
  });

  it("counts the archive from the history itself", () => {
    const stats = archiveStats(HISTORY);
    const seasons = HISTORY_LEAGUES.map((code) => HISTORY.leagues[code] ?? []);
    assert.equal(stats.leagues, seasons.filter((s) => s.length > 0).length);
    assert.equal(stats.seasons, seasons.reduce((n, s) => n + s.length, 0));
    assert.equal(stats.firstYear, Math.min(...seasons.flat().map((s) => s.year)));
    const small = { leagues: { PL: [{ year: 2019 }, { year: 2020 }], DED: [{ year: 2017 }], SA: [] } } as unknown as HistoryFile;
    assert.deepEqual(archiveStats(small), { leagues: 2, seasons: 3, firstYear: 2017 });
  });

  it("names each of the day's competitions once, with links that exist, and nothing of the answers", () => {
    for (const locale of LOCALES) {
      for (const date of days("2026-01-01", 120)) {
        const questions = dailyQuiz(date, locale, HISTORY, LIVE);
        const competitions = quizCompetitions(questions);
        assert.deepEqual(competitions.map((c) => c.code), [...new Set(questions.map((q) => q.league))], `${date} ${locale}: each league once, in order`);
        for (const c of competitions) {
          const slug = c.simulator.slice(1);
          assert.ok(getLeagueBySlug(slug), `${c.simulator}: a league page`);
          const asked = questions.filter((q) => q.league === c.code);
          const past = asked.some((q) => q.kind !== "likelier");
          assert.equal(c.pastWinners, past && PAST_WINNERS_SLUGS.includes(slug) ? `/${slug}/past-winners` : undefined, `${date} ${c.code}: past winners`);
          assert.equal(c.odds, asked.some((q) => q.kind === "likelier") ? `/${slug}/odds` : undefined, `${date} ${c.code}: odds`);
        }
        const shown = JSON.stringify(competitions);
        for (const q of questions) {
          if (q.season) assert.ok(!shown.includes(q.season), `${date}: no season (${q.season})`);
          for (const o of q.options) assert.ok(!shown.includes(o.name), `${date}: no club (${o.name})`);
        }
      }
    }
  });

  it("features four archives a language's visitors follow first", () => {
    const first = { en: "PL", pt: "BSA", es: "PD" } as const;
    for (const locale of LOCALES) {
      const featured = featuredArchives(locale);
      assert.equal(featured.length, 4);
      assert.equal(featured[0]!.code, first[locale]);
      assert.equal(new Set(featured.map((f) => f.code)).size, 4);
      for (const f of featured) assert.ok(PAST_WINNERS_SLUGS.includes(f.path.split("/")[1]!) && f.path.endsWith("/past-winners"), f.path);
    }
  });

  it("has the guide's words in every language, filled in cleanly", () => {
    const keys = Object.keys(messages("en").Quiz.guide).sort();
    for (const locale of LOCALES) {
      const m = messages(locale);
      assert.deepEqual(Object.keys(m.Quiz.guide).sort(), keys, `${locale}: the same keys`);
      const t = createTranslator({ locale, messages: m, namespace: "Quiz" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
      const values = { count: "10,000", leagues: 9, seasons: 99, firstYear: "2015" };
      for (const key of keys) {
        const text = t(`guide.${key}`, values);
        assert.ok(text.length > 0 && !/[{}]/.test(text), `${locale} guide.${key}: ${text}`);
        assert.ok(!text.includes("\u2014"), `${locale} guide.${key}: no em dash`);
      }
      assert.ok(t("guide.howHistory", values).includes("2015") && !t("guide.howHistory", values).includes("2,015"), `${locale}: the year as written`);
    }
  });
});
