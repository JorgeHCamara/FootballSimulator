import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import type { SiteLocale } from "../config/leagues.ts";
import { CLUB_MAX, decodeWorldResult, encodeWorldResult, resultHeadline, resultSeason, worldCardPath, type WorldResult } from "./worldCard.ts";

const messages = (locale: SiteLocale) => JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
const world = (locale: SiteLocale) => createTranslator({ locale, messages: messages(locale), namespace: "World" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

const hull: WorldResult = { club: "Hull City", code: "ELC", position: 2, note: "P", year: 2031, cups: ["FAC"] };

describe("My World result card: the link (issue #180)", () => {
  it("round-trips a result, accents and all, in a short URL-safe code", () => {
    for (const r of [hull, { club: "São Paulo", code: "BSA", position: 1, note: "C", year: 2027, cups: ["CDB"] }, { club: "Atlético de Madrid", code: "PD", position: 18, note: "R", year: 2040, cups: [] }] as WorldResult[]) {
      const code = encodeWorldResult(r);
      assert.match(code, /^[A-Za-z0-9_-]+$/);
      assert.ok(code.length < 120, code);
      assert.deepEqual(decodeWorldResult(code), r);
    }
    assert.equal(worldCardPath("pt", "abc"), "/pt/my-world/card/abc");
  });

  it("a long name is cut to the card's limit", () => {
    const long = decodeWorldResult(encodeWorldResult({ ...hull, club: "X".repeat(60) }));
    assert.equal(long?.club.length, CLUB_MAX);
  });

  it("anything that isn't a result is undefined (a 404, nothing drawn)", () => {
    const bad = [
      "",
      "not base64!",
      "A".repeat(300),
      b64({ club: "Hull" }),
      b64([2, "Hull City", "ELC", 2, "P", 2031, []]),
      b64([1, "", "ELC", 2, "P", 2031, []]),
      b64([1, "Hull\nCity", "ELC", 2, "P", 2031, []]),
      b64([1, "Hull City", "XYZ", 2, "P", 2031, []]),
      b64([1, "Hull City", "ELC", 0, "P", 2031, []]),
      b64([1, "Hull City", "ELC", 2.5, "P", 2031, []]),
      b64([1, "Hull City", "ELC", 2, "Q", 2031, []]),
      b64([1, "Hull City", "ELC", 2, "P", 1999, []]),
      // A cup of another country, or the same cup twice.
      b64([1, "Hull City", "ELC", 2, "P", 2031, ["CDB"]]),
      b64([1, "Hull City", "ELC", 2, "P", 2031, ["FAC", "FAC"]]),
      Buffer.from([0xff, 0xfe]).toString("base64url"),
    ];
    for (const code of bad) assert.equal(decodeWorldResult(code), undefined, code);
  });

  it("the headline is the season review's, in every language", () => {
    assert.equal(resultHeadline(hull, "en", world("en")), "Promoted! Hull City finished 2nd in the Championship and go up to the Premier League.");
    // The top division's champions: no division above to go up to.
    assert.equal(resultHeadline({ club: "Palmeiras", code: "BSA", position: 1, note: "C" }, "en", world("en")), `Champions! Palmeiras won ${world("en")("leagues.BSA.the")}.`);
    for (const locale of ["en", "pt", "es"] as const) {
      const t = world(locale);
      for (const r of [hull, { ...hull, note: "", position: 12 }, { ...hull, note: "R", position: 23 }, { ...hull, code: "EL2", note: "R", position: 24 }, { ...hull, note: "W", position: 5 }, { ...hull, note: "O", position: 4 }, { ...hull, code: "PL", note: "C", position: 1 }] as WorldResult[]) {
        const headline = resultHeadline(r, locale, t);
        assert.ok(headline.includes("Hull City"), `${locale}: ${headline}`);
        assert.doesNotMatch(headline, /\{|\}|leagues\.|review\./, `${locale}: ${headline}`);
      }
    }
  });

  it("the season's label follows the club's country (calendar years in Brazil and Argentina)", () => {
    assert.equal(resultSeason(hull), "2031/32");
    assert.equal(resultSeason({ code: "BSA", year: 2031 }), "2031");
  });

  it("the card's words exist in every language", () => {
    for (const locale of ["en", "pt", "es"] as const) {
      const t = world(locale);
      for (const key of ["shareTitle", "metaTitle"]) assert.doesNotMatch(t(`card.${key}`, { club: "Hull City", season: "2031/32" }), /\{/, `${locale} ${key}`);
      for (const key of ["shareNote", "eyebrow", "trophies", "cta"]) assert.ok(t(`card.${key}`), `${locale} ${key}`);
      assert.ok(t("card.metaDescription", { club: "Brighton & Hove Albion", season: "2031/32" }).length <= 155, locale);
    }
  });
});
