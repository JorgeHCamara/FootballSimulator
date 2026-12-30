import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FAN_LEAGUES } from "../../../config/fanLeagues.ts";
import { routing } from "../../../i18n/routing.ts";
import { SEASON_DAYS } from "../../../lib/fanLeagues.ts";
import { alternates, SITE_URL } from "../../../lib/site.ts";
import { fanCopy } from "./copy.ts";
import { fanLeagueGuide } from "./discovery.ts";
import { invites } from "./invite.ts";
import { weeklyBonuses } from "../../../lib/fanWeeks.ts";
import { weeklyCopy } from "./weeklyCopy.ts";

describe("Fan Leagues public guide", () => {
  for (const locale of routing.locales) {
    it(`has one canonical game and the visible answers in ${locale}`, () => {
      const guide = fanLeagueGuide(locale);
      const [game, crumbs, faq] = guide.data;
      const canonical = alternates(locale, "/fan-leagues");
      assert.equal(game.url, SITE_URL + canonical.canonical);
      assert.equal(game.image, `${game.url}/opengraph-image`);
      assert.equal(game.inLanguage, locale);
      assert.equal(game.description, `${guide.intro} ${guide.rally}`);
      const point = { en: "your point", pt: "seu ponto", es: "tu punto" }[locale];
      assert.ok(guide.intro.includes(point));
      assert.doesNotMatch(JSON.stringify([guide, fanCopy[locale], invites[locale]]), /\bvot\p{L}*/iu);
      assert.equal(game.isAccessibleForFree, true);
      assert.equal(crumbs.itemListElement[1].item, game.url);
      assert.equal(faq.url, `${game.url}#faq-title`);
      assert.equal(faq.inLanguage, locale);
      assert.deepEqual(faq.mainEntity.map(question => ({ q: question.name, a: question.acceptedAnswer.text })), guide.items);
      assert.equal(guide.items.length, 6);
      const weekly = guide.items[1]!.a;
      assert.equal(guide.items[0]!.a, fanCopy[locale].ruleDaily);
      const messages = [fanCopy[locale], weeklyCopy[locale], invites[locale]].flatMap(copy => Object.values(copy));
      assert.doesNotMatch(JSON.stringify(messages), /\b(ip|network|rede|red)\b/i);
      assert.equal(weekly, weeklyCopy[locale].summary);
      const explanation = weeklyCopy[locale].bonusRules.join(" ");
      assert.doesNotMatch(explanation, /\b(ip|network|rede|red)\b/i);
      assert.match(explanation, /00:00 UTC/);
      assert.deepEqual(explanation.match(/\+\d+/g)?.map(Number), [
        10, 20, weeklyBonuses([20, 20, 20])[1], weeklyBonuses([10, 10, 10])[1], weeklyBonuses([20, 12, 20])[1],
      ]);
      assert.ok(weekly.includes({ en: "weekly target", pt: "meta semanal", es: "meta semanal" }[locale]));
      assert.deepEqual(weekly.match(/\+\d+/g)?.map(Number), weeklyBonuses([10, 10, 10, 10, 10]));
      assert.doesNotMatch(JSON.stringify(faq), /\b(ip|network|rede|red)\b/i);
      assert.doesNotMatch(JSON.stringify(guide), /\{\w+\}/);
      assert.ok(guide.coverage.includes(String(FAN_LEAGUES.reduce((sum, league) => sum + league.clubs.length, 0))));
      assert.ok(guide.coverage.includes(String(FAN_LEAGUES.length)));
      for (const { country } of FAN_LEAGUES) {
        assert.ok(guide.regions.some(region => region.countries.includes(fanCopy[locale].countries[country])), country);
      }
      const answers = guide.items.map(item => item.a).join(" ");
      assert.ok(answers.includes(String(SEASON_DAYS)));
      for (const phrase of ["UTC", "Champions League", "Europa League", "Conference League", "Libertadores", locale === "pt" ? "Sul-Americana" : "Sudamericana"]) {
        assert.ok(answers.includes(phrase), phrase);
      }
    });
  }
});
