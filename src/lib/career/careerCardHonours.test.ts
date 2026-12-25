import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  CAREER_CARD_HONOURS,
  fitHonourLine,
  honourLine,
  layoutCareerCardHonours,
  type HonourItem,
} from "./careerCardHonours.ts";

/** Conservative 17px card measure: wider than Inter Tight so a pass still holds on the canvas. */
const measure = (text: string) => [...text].length * 9.4;

const copy = (locale: "en" | "pt" | "es") => {
  const messages = JSON.parse(readFileSync(new URL(`../../../messages/${locale}.json`, import.meta.url), "utf8"));
  const career = messages.Career as {
    awards: string; ballon: string; fifa: string; topScorer: string;
    end: { titles: string; noTrophies: string };
    tournaments: { copa: string };
  };
  return career;
};

const crowdedTrophies: HonourItem[] = [
  { count: 2, label: "Champions League" },
  { count: 1, label: "Copa América" },
  { count: 4, label: "Premier League" },
  { count: 3, label: "FA Cup" },
  { count: 6, label: "League Cup" },
];

describe("Career Card honours line", () => {
  it("keeps the existing two-item honour line when everything fits", () => {
    assert.equal(
      honourLine(crowdedTrophies, 16, "No titles yet."),
      "2x Champions League  ·  1x Copa América  ·  +13",
    );
  });

  it("drops named trophies for +N before clipping", () => {
    const fitted = fitHonourLine("Titles", crowdedTrophies, 16, "No titles yet.", 220, measure);
    assert.match(fitted, /^Titles  ·  /);
    assert.ok(measure(fitted) <= 220);
    assert.match(fitted, /\+\d+|…|\+16/);
  });

  for (const locale of ["en", "pt", "es"] as const) {
    it(`keeps 48px between long trophies and individual awards in ${locale.toUpperCase()}`, () => {
      const t = copy(locale);
      const prizes: HonourItem[] = [
        { count: 2, label: t.ballon },
        { count: 1, label: t.fifa },
        { count: 3, label: t.topScorer },
      ];
      const layout = layoutCareerCardHonours({
        titlesLabel: t.end.titles,
        trophies: crowdedTrophies.map(item => item.label === "Copa América" ? { ...item, label: t.tournaments.copa } : item),
        trophyTotal: 16,
        noTrophies: t.end.noTrophies,
        awardsLabel: t.awards,
        prizes,
        awardTotal: 6,
        measure,
      });
      assert.equal(layout.trophyX, CAREER_CARD_HONOURS.left);
      assert.equal(layout.awardsX, CAREER_CARD_HONOURS.right);
      assert.ok(layout.gap >= CAREER_CARD_HONOURS.gap, `${locale} gap ${layout.gap}`);
      assert.ok(layout.trophyWidth <= layout.trophyMax);
      assert.equal(layout.trophyX + layout.trophyWidth + layout.gap + layout.awardsWidth, CAREER_CARD_HONOURS.right);
      assert.match(layout.trophies, new RegExp(`^${t.end.titles}`));
      assert.match(layout.awards, new RegExp(`^${t.awards}`));
      assert.doesNotMatch(layout.trophies + layout.awards, /[–—]/);
    });
  }

  it("still separates the reported English titles line from a single top-scorer award", () => {
    const t = copy("en");
    const layout = layoutCareerCardHonours({
      titlesLabel: t.end.titles,
      trophies: [
        { count: 2, label: "Champions League" },
        { count: 1, label: "Copa América" },
      ],
      trophyTotal: 16,
      noTrophies: t.end.noTrophies,
      awardsLabel: t.awards,
      prizes: [{ count: 1, label: t.topScorer }],
      awardTotal: 1,
      measure,
    });
    assert.equal(layout.trophies, "Titles  ·  2x Champions League  ·  1x Copa América  ·  +13");
    assert.equal(layout.awards, "Individual awards  ·  1x Top scorer");
    assert.ok(layout.gap >= CAREER_CARD_HONOURS.gap);
  });

  it("fits empty trophy copy beside awards in Portuguese", () => {
    const t = copy("pt");
    const layout = layoutCareerCardHonours({
      titlesLabel: t.end.titles,
      trophies: [],
      trophyTotal: 0,
      noTrophies: t.end.noTrophies,
      awardsLabel: t.awards,
      prizes: [{ count: 1, label: t.fifa }, { count: 2, label: t.topScorer }],
      awardTotal: 3,
      measure,
    });
    assert.ok(layout.gap >= CAREER_CARD_HONOURS.gap);
    assert.match(layout.trophies, /Nenhum título conquistado|Títulos/);
  });
});
