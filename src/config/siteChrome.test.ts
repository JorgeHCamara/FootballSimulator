import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { SITE_CHROME } from "./siteChrome.ts";

const LOCALES = ["en", "pt", "es"] as const;
const messages = (locale: string) => JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8")) as Record<string, Record<string, string>>;

/*
 * The footer and the header's logo link read their words from SITE_CHROME, static data bundled with the code (#222), not
 * from the messages the page sends. They are copies: this fails when a message changes and its copy doesn't.
 */
describe("the footer's and header's static words", () => {
  const sources = {
    tagline: ["Footer", "tagline"],
    disclaimer: ["Footer", "disclaimer"],
    americasAsia: ["Footer", "americasAsia"],
    more: ["Footer", "more"],
    allCompetitions: ["Footer", "allCompetitions"],
    about: ["Footer", "about"],
    privacy: ["Footer", "privacy"],
    contact: ["Footer", "contact"],
    attribution: ["Footer", "attribution"],
    crestCredit: ["Footer", "crestCredit"],
    otherLeagues: ["Seo", "otherLeagues"],
    home: ["Nav", "home"],
    latestOdds: ["Nav", "latestOdds"],
    myWorld: ["Nav", "myWorld"],
    career: ["Nav", "career"],
    cups: ["Nav", "cups"],
    polls: ["Nav", "polls"],
    headToHead: ["Nav", "headToHead"],
    fanLeagues: ["Nav", "fanLeagues"],
    quizTitle: ["Home", "quizTitle"],
    europe: ["Continents", "Europe"],
  } as const;

  for (const locale of LOCALES) {
    it(`${locale}: every word is its message's`, () => {
      const all = messages(locale);
      for (const [key, [namespace, name]] of Object.entries(sources)) {
        assert.equal(SITE_CHROME[locale][key as keyof typeof sources], all[namespace]![name], `${locale} ${namespace}.${name}`);
      }
      assert.deepEqual(Object.keys(SITE_CHROME[locale]).sort(), Object.keys(sources).sort(), "no word without a source, none missing");
    });
  }

  it("the competition count is the only thing a word takes, written the way the message is", () => {
    for (const locale of LOCALES) assert.match(SITE_CHROME[locale].more, /^\+\{count\} \p{L}+$/u, locale);
  });

  it("the footer and the header are client components that take no messages from the page", () => {
    for (const file of ["SiteFooter", "SiteHeader"]) {
      const source = readFileSync(new URL(`../components/${file}.tsx`, import.meta.url), "utf8");
      assert.match(source, /^"use client";/, `${file} is a client component: its tree stays out of the page's RSC data`);
      assert.doesNotMatch(source, /useTranslations|getTranslations/, `${file} reads SITE_CHROME, not messages`);
    }
  });
});
