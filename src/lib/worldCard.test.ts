import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import type { SiteLocale } from "../config/leagues.ts";
import { WORLD_CLUBS } from "../data/worldClubs.ts";
import { decodeWorldResult, encodeWorldResult, resultHeadline, resultSeason, worldCardPath, type WorldResult } from "./worldCard.ts";
import { resolveWorldResult, worldClubName } from "./worldCardClub.ts";

const messages = (locale: SiteLocale) => JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
const world = (locale: SiteLocale) => createTranslator({ locale, messages: messages(locale), namespace: "World" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

// Real clubs by their ids in the site's data (src/data/worldClubs.ts).
const HULL = 306;
const PALMEIRAS = 2029;
const ATLETICO = 1068;
const hull: WorldResult = { clubId: HULL, code: "ELC", position: 2, note: "P", year: 2031, cups: ["FAC"] };

describe("My World result card: the link names a real club by id (issue #180, PR #196's review)", () => {
  it("round-trips a result in a short URL-safe code; the club is an id, not a name", () => {
    for (const r of [hull, { clubId: PALMEIRAS, code: "BSA", position: 1, note: "C", year: 2027, cups: ["CDB"] }, { clubId: ATLETICO, code: "PD", position: 18, note: "R", year: 2040, cups: [] }] as WorldResult[]) {
      const code = encodeWorldResult(r);
      assert.match(code, /^[A-Za-z0-9_-]+$/);
      assert.ok(code.length < 80, code);
      assert.deepEqual(decodeWorldResult(code), r);
      assert.doesNotMatch(Buffer.from(code, "base64url").toString(), /Hull|Palmeiras|Atl/);
    }
    assert.equal(worldCardPath("pt", "abc"), "/pt/my-world/card/abc");
  });

  it("the club's name comes from the site's list of My World's clubs, for its division's country", async () => {
    assert.equal(WORLD_CLUBS.ENG?.[HULL], "Hull City");
    assert.equal(await worldClubName("ELC", HULL), "Hull City");
    assert.equal(await worldClubName("BSA", PALMEIRAS), "Palmeiras");
    // Not a club of that country, or of any.
    assert.equal(await worldClubName("PD", HULL), undefined);
    assert.equal(await worldClubName("PL", 99_999_998), undefined);
    assert.deepEqual(await resolveWorldResult(encodeWorldResult(hull)), { ...hull, club: "Hull City" });
    assert.equal(await resolveWorldResult(encodeWorldResult({ ...hull, clubId: 99_999_998 })), undefined);
  });

  it("anything that isn't a result is undefined (a 404, nothing drawn, no year-long cache)", async () => {
    const bad = [
      "",
      "not base64!",
      "A".repeat(300),
      b64({ club: "Hull" }),
      // The first links (version 1, the club by name) and made-up ones: a name where the id goes.
      b64([1, "Hull City", "ELC", 2, "P", 2031, []]),
      b64([1, "Not A Real Club", "PL", 1, "C", 2031, ["FAC"]]),
      b64([2, "Not A Real Club", "PL", 1, "C", 2031, ["FAC"]]),
      b64([2, "306", "ELC", 2, "P", 2031, []]),
      b64([2, 0, "ELC", 2, "P", 2031, []]),
      b64([2, 3.5, "ELC", 2, "P", 2031, []]),
      b64([3, HULL, "ELC", 2, "P", 2031, []]),
      b64([2, HULL, "XYZ", 2, "P", 2031, []]),
      b64([2, HULL, "ELC", 0, "P", 2031, []]),
      b64([2, HULL, "ELC", 2.5, "P", 2031, []]),
      b64([2, HULL, "ELC", 2, "Q", 2031, []]),
      b64([2, HULL, "ELC", 2, "P", 1999, []]),
      // A cup of another country, or the same cup twice.
      b64([2, HULL, "ELC", 2, "P", 2031, ["CDB"]]),
      b64([2, HULL, "ELC", 2, "P", 2031, ["FAC", "FAC"]]),
      Buffer.from([0xff, 0xfe]).toString("base64url"),
    ];
    for (const code of bad) {
      assert.equal(decodeWorldResult(code), undefined, code);
      assert.equal(await resolveWorldResult(code), undefined, code);
    }
  });

  it("the headline is the season review's, with the club's name, in every language", () => {
    const named = { ...hull, club: "Hull City" };
    assert.equal(resultHeadline(named, "en", world("en")), "Promoted! Hull City finished 2nd in the Championship and go up to the Premier League.");
    // The top division's champions: no division above to go up to.
    assert.equal(resultHeadline({ club: "Palmeiras", code: "BSA", position: 1, note: "C" }, "en", world("en")), `Champions! Palmeiras won ${world("en")("leagues.BSA.the")}.`);
    for (const locale of ["en", "pt", "es"] as const) {
      const t = world(locale);
      for (const r of [named, { ...named, note: "", position: 12 }, { ...named, note: "R", position: 23 }, { ...named, code: "EL2", note: "R", position: 24 }, { ...named, note: "W", position: 5 }, { ...named, note: "O", position: 4 }, { ...named, code: "PL", note: "C", position: 1 }] as (WorldResult & { club: string })[]) {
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
