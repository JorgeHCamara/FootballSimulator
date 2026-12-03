import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator } from "next-intl";
import type { SiteLocale } from "../config/leagues.ts";
import { WORLD_CLUBS } from "../data/worldClubs.ts";
import { decodeWorldResult, encodeWorldResult, resultHeadline, resultPosition, resultSeason, SAMPLE_ID_STEP, worldCardPath, type WorldSummary } from "./worldCard.ts";
import { resolveWorldResult, worldClub } from "./worldCardClub.ts";
import { LOWER_LEAGUE_CLUBS } from "./worldCountries.ts";

const messages = (locale: SiteLocale) => JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
const world = (locale: SiteLocale) => createTranslator({ locale, messages: messages(locale), namespace: "World" }) as unknown as (key: string, values?: Record<string, string | number>) => string;
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

// Real clubs by their ids in the site's data (src/data/worldClubs.ts).
const HULL = 306;
const LIVERPOOL = 364;
const LEEDS = 357;
const BOLTON = 358;
const WREXHAM = 352;
const WOLVES = 380;
const SUNDERLAND = 366;
const PALMEIRAS = 2029;
const FLAMENGO = 819;
const INTER_LIMEIRA = 20107;
const ATLETICO = 1068;

/** England's season: Hull 2nd in the Championship, a new club (id 0) winning the EFL Cup, and 4 clubs the list can't name among the movers. */
const england: WorldSummary = {
  country: "ENG",
  year: 2031,
  clubId: HULL,
  code: "ELC",
  position: 2,
  champions: [
    { code: "PL", clubId: LIVERPOOL },
    { code: "ELC", clubId: LEEDS },
    { code: "EL1", clubId: BOLTON },
    { code: "EL2", clubId: WREXHAM },
  ],
  cups: [
    { code: "FAC", clubId: WOLVES },
    { code: "EFC", clubId: 0 },
  ],
  moves: [
    { upper: "PL", up: [LEEDS, SUNDERLAND], upMore: 1, down: [WOLVES], downMore: 0 },
    { upper: "ELC", up: [BOLTON], upMore: 0, down: [HULL, SUNDERLAND], downMore: 0 },
    { upper: "EL1", up: [WREXHAM], upMore: 3, down: [BOLTON], downMore: 0 },
    { upper: "EL2", up: [], upMore: 2, down: [WREXHAM], downMore: 0 },
  ],
};
const brazil: WorldSummary = {
  country: "BRA",
  year: 2027,
  clubId: PALMEIRAS,
  code: "BSA",
  position: 1,
  champions: [
    { code: "BSA", clubId: PALMEIRAS },
    { code: "BSB", clubId: INTER_LIMEIRA },
    { code: "BSC", clubId: FLAMENGO },
  ],
  cups: [{ code: "CDB", clubId: FLAMENGO }],
  moves: [
    { upper: "BSA", up: [INTER_LIMEIRA], upMore: 0, down: [FLAMENGO], downMore: 0 },
    { upper: "BSB", up: [FLAMENGO], upMore: 0, down: [INTER_LIMEIRA], downMore: 0 },
    { upper: "BSC", up: [INTER_LIMEIRA], upMore: 0, down: [FLAMENGO], downMore: 0 },
  ],
};
const argentina: WorldSummary = {
  country: "ARG",
  year: 2030,
  clubId: 5,
  code: "ARG",
  position: 4,
  champions: [
    { code: "ARG", clubId: 5, tournament: "apertura" },
    { code: "ARG", clubId: 16, tournament: "clausura" },
    { code: "PN", clubId: 8 },
  ],
  cups: [{ code: "CAR", clubId: 0 }],
  moves: [
    { upper: "ARG", up: [8], upMore: 0, down: [5], downMore: 0 },
    { upper: "PN", up: [], upMore: 4, down: [16], downMore: 0 },
  ],
};

describe("My World country card: the link names real clubs by id (issues #180 and #214, PR #196's review)", () => {
  it("round-trips a summary in a URL-safe code made of ids, codes and counts: no club names", () => {
    for (const s of [england, brazil, argentina]) {
      const code = encodeWorldResult(s);
      assert.match(code, /^[A-Za-z0-9_-]+$/);
      assert.ok(code.length < 600, `${code.length}`);
      assert.deepEqual(decodeWorldResult(code), s);
      assert.doesNotMatch(Buffer.from(code, "base64url").toString(), /Hull|Palmeiras|Atl|Liverpool|Leeds/);
    }
    assert.equal(worldCardPath("pt", "abc"), "/pt/my-world/card/abc");
  });

  it("the biggest summary (every list at its most) stays within the link's limit", () => {
    // Six-digit ids (the list's largest is 131858), 12 named a side in each of the 4 blocks, the counts at their most.
    const ids = Array.from({ length: 12 }, (_, i) => 900_000 + i);
    const big: WorldSummary = { ...england, moves: england.moves.map((m) => ({ ...m, up: ids, upMore: 99, down: ids, downMore: 99 })) };
    const code = encodeWorldResult(big);
    assert.ok(code.length <= 1500, `${code.length}`);
    assert.deepEqual(decodeWorldResult(code), big);
  });

  it("every club's names come from the site's list of My World's clubs, for the card's country", async () => {
    assert.deepEqual(WORLD_CLUBS.ENG?.[HULL], ["Hull City", "Hull", "HUL"]);
    assert.deepEqual(worldClub("ENG", HULL), { name: "Hull City", shortName: "Hull", tla: "HUL" });
    assert.equal(worldClub("BRA", PALMEIRAS)?.name, "Palmeiras");
    assert.equal(worldClub("ESP", ATLETICO)?.shortName, "Atlético");
    // The National League's and Série D's clubs are on the list too (they come up into the pyramid).
    const lower = LOWER_LEAGUE_CLUBS.ENG.find((c) => c.espnId !== undefined)!;
    assert.equal(worldClub("ENG", lower.espnId!)?.name, lower.name);
    // Not a club of that country, or of any.
    assert.equal(worldClub("ESP", HULL), undefined);
    assert.equal(worldClub("ENG", 99_999_998), undefined);
    const resolved = await resolveWorldResult(encodeWorldResult(england));
    assert.equal(resolved?.club.name, "Hull City");
    assert.deepEqual(resolved?.championClubs.map((c) => c?.shortName), ["Liverpool", "Leeds", "Bolton", "Wrexham"]);
    assert.deepEqual(resolved?.cupClubs.map((c) => c?.shortName), ["Wolves", undefined], "a new club (id 0) has no names: the card says so");
    assert.deepEqual(resolved?.upClubs.map((l) => l.map((c) => c.shortName)), [["Leeds", "Sunderland"], ["Bolton"], ["Wrexham"], []]);
    assert.deepEqual(resolved?.downClubs.map((l) => l.map((c) => c.shortName)), [["Wolves"], ["Hull", "Sunderland"], ["Bolton"], ["Wrexham"]]);
  });

  it("with the sample data a number shared by a club in each division names the nth of them, so the card shows the club the app shows", () => {
    const before = process.env.FOOTSIMU_SAMPLE_DATA;
    process.env.FOOTSIMU_SAMPLE_DATA = "1";
    try {
      const names = [0, 1, 2, 3].map((n) => worldClub("ENG", 7 + n * SAMPLE_ID_STEP)?.name);
      assert.ok(names.every((name) => name), "every division has a club 7");
      assert.equal(new Set(names).size, 4, "four different clubs");
      // 22 is only a club of the Championship, League One and League Two (the Premier League has 20).
      assert.equal(new Set([0, 1, 2].map((n) => worldClub("ENG", 22 + n * SAMPLE_ID_STEP)?.name)).size, 3);
      assert.equal(worldClub("ENG", 22 + 3 * SAMPLE_ID_STEP), undefined);
      assert.equal(worldClub("ENG", 99_999_998), undefined);
    } finally {
      if (before === undefined) delete process.env.FOOTSIMU_SAMPLE_DATA;
      else process.env.FOOTSIMU_SAMPLE_DATA = before;
    }
    // The real list has no such ids.
    assert.equal(worldClub("ENG", HULL + SAMPLE_ID_STEP), undefined);
  });

  it("anything that isn't a summary is undefined (a 404, nothing drawn, no year-long cache)", async () => {
    const good = JSON.parse(Buffer.from(encodeWorldResult(england), "base64url").toString()) as unknown[];
    const with_ = (index: number, value: unknown) => b64(good.map((v, i) => (i === index ? value : v)));
    const bad = [
      "",
      "not base64!",
      "A".repeat(1600),
      b64({ club: "Hull" }),
      // The first links (version 1, the club by name), the visitor's club alone (version 2) and made-up ones.
      b64([1, "Hull City", "ELC", 2, "P", 2031, []]),
      b64([2, HULL, "ELC", 2, "P", 2031, ["FAC"]]),
      b64([2, "Not A Real Club", "PL", 1, "C", 2031, ["FAC"]]),
      b64([4, ...good.slice(1)]),
      b64(good.slice(0, 8)),
      // A name where an id goes, or no id at all.
      with_(3, "Hull City"),
      with_(3, "306"),
      with_(3, 0),
      with_(3, 3.5),
      with_(3, 100_000_000),
      // A country, division, place or season that isn't one (or the division of another country).
      with_(1, "XXX"),
      with_(1, "BRA"),
      with_(4, "XYZ"),
      with_(4, "PD"),
      with_(5, 0),
      with_(5, 2.5),
      with_(2, 1999),
      // Champions: a name, a league of another country, one missing, out of order, a lone tournament.
      with_(6, [["PL", "Liverpool", 0], ["ELC", LEEDS, 0], ["EL1", BOLTON, 0], ["EL2", WREXHAM, 0]]),
      with_(6, [["PL", LIVERPOOL, 0], ["ELC", LEEDS, 0], ["EL1", BOLTON, 0]]),
      with_(6, [["PL", LIVERPOOL, 0], ["BSA", LEEDS, 0], ["EL1", BOLTON, 0], ["EL2", WREXHAM, 0]]),
      with_(6, [["ELC", LEEDS, 0], ["PL", LIVERPOOL, 0], ["EL1", BOLTON, 0], ["EL2", WREXHAM, 0]]),
      with_(6, [["PL", LIVERPOOL, 1], ["ELC", LEEDS, 0], ["EL1", BOLTON, 0], ["EL2", WREXHAM, 0]]),
      with_(6, [["PL", LIVERPOOL, 0], ["PL", LEEDS, 0], ["ELC", LEEDS, 0], ["EL1", BOLTON, 0], ["EL2", WREXHAM, 0]]),
      // Cups: another country's, out of order, missing, a name.
      with_(7, [["CDB", WOLVES], ["EFC", 0]]),
      with_(7, [["EFC", 0], ["FAC", WOLVES]]),
      with_(7, [["FAC", WOLVES]]),
      with_(7, [["FAC", "Wolves"], ["EFC", 0]]),
      // Movers: names, ids twice, a negative count, a block missing or out of order, a list too long.
      with_(8, (good[8] as unknown[][]).map((m, i) => (i === 0 ? ["PL", ["Leeds"], 0, [], 0] : m))),
      with_(8, (good[8] as unknown[][]).map((m, i) => (i === 0 ? ["PL", [LEEDS, LEEDS], 0, [], 0] : m))),
      with_(8, (good[8] as unknown[][]).map((m, i) => (i === 0 ? ["PL", [], -1, [], 0] : m))),
      with_(8, (good[8] as unknown[][]).slice(1)),
      with_(8, [...(good[8] as unknown[][])].reverse()),
      with_(8, (good[8] as unknown[][]).map((m, i) => (i === 0 ? ["PL", Array.from({ length: 13 }, (_, k) => k + 1), 0, [], 0] : m))),
      Buffer.from([0xff, 0xfe]).toString("base64url"),
    ];
    for (const code of bad) {
      assert.equal(decodeWorldResult(code), undefined, code.slice(0, 60));
      assert.equal(await resolveWorldResult(code), undefined, code.slice(0, 60));
    }
  });

  it("a link naming a club the list doesn't have is a 404 whichever place the id is in: the visitor's club, a champion, a cup, a mover", async () => {
    const FAKE = 99_999_998;
    const fakes: WorldSummary[] = [
      { ...england, clubId: FAKE },
      { ...england, clubId: ATLETICO },
      { ...england, champions: england.champions.map((c, i) => (i === 1 ? { ...c, clubId: FAKE } : c)) },
      { ...england, cups: england.cups.map((c, i) => (i === 0 ? { ...c, clubId: PALMEIRAS } : c)) },
      { ...england, moves: england.moves.map((m, i) => (i === 2 ? { ...m, up: [FAKE] } : m)) },
      { ...england, moves: england.moves.map((m, i) => (i === 3 ? { ...m, down: [PALMEIRAS] } : m)) },
    ];
    for (const s of fakes) {
      assert.ok(decodeWorldResult(encodeWorldResult(s)), "a well-formed link…");
      assert.equal(await resolveWorldResult(encodeWorldResult(s)), undefined, "…that names no club of the list");
    }
    assert.ok(await resolveWorldResult(encodeWorldResult(england)));
  });

  it("the place line and the in-app headline say the season in every language", () => {
    assert.equal(resultPosition(england, "en", world("en")), "2nd in the Championship");
    assert.equal(resultPosition(brazil, "pt", world("pt")), "1º na Série A");
    assert.equal(resultPosition({ code: "PD", position: 3 }, "es", world("es")), "3.º en LaLiga");
    const named = { club: "Hull City", code: "ELC" as const, position: 2, note: "P" as const };
    assert.equal(resultHeadline(named, "en", world("en")), "Promoted! Hull City finished 2nd in the Championship and go up to the Premier League.");
    for (const locale of ["en", "pt", "es"] as const) {
      const t = world(locale);
      for (const r of [named, { ...named, note: "" as const, position: 12 }, { ...named, note: "R" as const, position: 23 }, { ...named, code: "EL2" as const, note: "R" as const, position: 24 }, { ...named, note: "W" as const, position: 5 }, { ...named, note: "O" as const, position: 4 }, { ...named, code: "PL" as const, note: "C" as const, position: 1 }]) {
        const headline = resultHeadline(r, locale, t);
        assert.ok(headline.includes("Hull City"), `${locale}: ${headline}`);
        assert.doesNotMatch(headline, /\{|\}|leagues\.|review\./, `${locale}: ${headline}`);
      }
    }
  });

  it("the season's label follows the country (calendar years in Brazil and Argentina)", () => {
    assert.equal(resultSeason(england), "2031/32");
    assert.equal(resultSeason(brazil), "2027");
    assert.equal(resultSeason(argentina), "2030");
  });

  it("the card's words exist in every language", () => {
    for (const locale of ["en", "pt", "es"] as const) {
      const t = world(locale);
      for (const key of ["shareTitle", "metaTitle"]) assert.doesNotMatch(t(`card.${key}`, { club: "Hull City", season: "2031/32" }), /\{/, `${locale} ${key}`);
      for (const key of ["shareNote", "eyebrow", "newClub", "cta"]) assert.ok(t(`card.${key}`), `${locale} ${key}`);
      assert.doesNotMatch(t("card.position", { position: "2nd", in: "in X" }), /\{/, locale);
      assert.ok(t("card.metaDescription", { club: "Brighton & Hove Albion", season: "2031/32" }).length <= 155, locale);
    }
  });
});
