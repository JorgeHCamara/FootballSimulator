import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import { h1Names, matchVerdict, verdictValues } from "./matchVerdict.ts";

const odds = (home: number, draw: number, away: number) => ({ home, draw, away });

describe("match verdict", () => {
  it("a clear favourite: the away side at 0.17 / 0.26 / 0.57", () => {
    assert.deepEqual(matchVerdict({ odds: odds(0.17, 0.26, 0.57) }), { lead: "favourite", team: "away" });
  });
  it("a clear favourite: the home side", () => {
    assert.deepEqual(matchVerdict({ odds: odds(0.6, 0.22, 0.18) }), { lead: "favourite", team: "home" });
  });
  it("a slight favourite: 0.10 between the wins", () => {
    assert.deepEqual(matchVerdict({ odds: odds(0.42, 0.26, 0.32) }), { lead: "slight", team: "home" });
    assert.deepEqual(matchVerdict({ odds: odds(0.32, 0.26, 0.42) }), { lead: "slight", team: "away" });
  });
  it("too close to call: 0.03 between the wins, and a tie", () => {
    assert.deepEqual(matchVerdict({ odds: odds(0.38, 0.27, 0.35) }), { lead: "close" });
    assert.deepEqual(matchVerdict({ odds: odds(0.35, 0.3, 0.35) }), { lead: "close" });
  });
  it("a draw likelier than either win", () => {
    assert.deepEqual(matchVerdict({ odds: odds(0.3, 0.4, 0.3) }), { lead: "draw" });
  });
  it("a draw only as likely as the likelier win is not the lead", () => {
    assert.deepEqual(matchVerdict({ odds: odds(0.38, 0.38, 0.24) }), { lead: "slight", team: "home" });
  });
  it("boundaries: exactly 0.05 is a slight favourite, exactly 0.15 a favourite", () => {
    assert.deepEqual(matchVerdict({ odds: odds(0.4, 0.25, 0.35) }), { lead: "slight", team: "home" });
    assert.deepEqual(matchVerdict({ odds: odds(0.35, 0.25, 0.4) }), { lead: "slight", team: "away" });
    assert.deepEqual(matchVerdict({ odds: odds(0.45, 0.25, 0.3) }), { lead: "favourite", team: "home" });
    // 0.35 − 0.20 is 0.1499… in floating point: still exactly 0.15.
    assert.deepEqual(matchVerdict({ odds: odds(0.35, 0.25, 0.2) }), { lead: "favourite", team: "home" });
  });
});

describe("verdict sentences", () => {
  const input = {
    odds: odds(0.17, 0.26, 0.57),
    scores: [
      { home: 0, away: 1, p: 0.16 },
      { home: 1, away: 1, p: 0.12 },
    ],
    xg: { home: 0.7, away: 1.537 },
    home: { shortName: "Schalke" },
    away: { shortName: "Dortmund" },
  };
  for (const lang of ["en", "pt", "es"] as const) {
    const messages = JSON.parse(readFileSync(new URL(`../../messages/${lang}.json`, import.meta.url), "utf8"));
    const t = createTranslator({ locale: lang, messages, namespace: "Match" });
    it(`${lang}: every lead and the score sentence have their message`, () => {
      for (const lead of ["favourite", "slight", "close", "draw"] as const) assert.ok(t(`verdict.${lead}`, { team: "X" }).length > 0);
      assert.ok(t("likelyTitle") && t("methodTitle") && t("formLatest"));
    });
    if (lang === "en")
      it("en: the issue's example", () => {
        const verdict = matchVerdict(input);
        const values = verdictValues(input, verdict, lang);
        assert.equal(`${t(`verdict.${verdict.lead}`, values)} ${t("verdictScore", values)}`, "Dortmund are the favourites. The model's likeliest score is 0–1 (16%), with expected goals of 0.70 for Schalke and 1.54 for Dortmund.");
      });
  }
});

describe("H1 club names", () => {
  it("the short name only when it differs from the full one", () => {
    assert.deepEqual(h1Names({ name: "Borussia Dortmund", shortName: "Dortmund" }), { full: "Borussia Dortmund", short: "Dortmund" });
    assert.deepEqual(h1Names({ name: "Arsenal", shortName: "Arsenal" }), { full: "Arsenal" });
  });
  it("the full name always", () => {
    for (const team of [
      { name: "FC Schalke 04", shortName: "Schalke" },
      { name: "Chelsea", shortName: "Chelsea" },
      { name: "Wolverhampton Wanderers", shortName: "" },
    ])
      assert.equal(h1Names(team).full, team.name);
  });
});
