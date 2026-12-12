import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { OUTCOMES } from "./chancePages.ts";
import { CDN_ONLY_NOINDEX_PAGES, CHANCES_CDN_SECONDS, CHANCES_CDN_STALE_SECONDS, ROUND_CDN_SECONDS, ROUND_CDN_STALE_SECONDS } from "./costChoices.ts";
import { chanceLinkRel, CLUB_CHANCE_PAGES_INDEXED, ODDS_ARCHIVE_INDEXED_ROUNDS, reportIndexing, reportLinkRel } from "./indexPolicy.ts";
import { CHANCE_OUTCOMES, CHANCES_SOURCE, noindexCdnRules, ROUND_SOURCE } from "./noindexCdn.ts";
import { roundFromParam } from "./oddsReports.ts";

// Next's own matcher for a config's `source`, the one that decides which addresses a header applies to.
const PATH_TO_REGEXP: string = "next/dist/compiled/path-to-regexp/index.js";
const pathToRegexpModule = (await import(PATH_TO_REGEXP)) as unknown as { pathToRegexp?: (path: string) => RegExp; default?: { pathToRegexp: (path: string) => RegExp } };
const pathToRegexp = (pathToRegexpModule.pathToRegexp ?? pathToRegexpModule.default!.pathToRegexp) as (path: string) => RegExp;

const read = (path: string) => readFileSync(new URL(`../app/${path}`, import.meta.url), "utf8");
const CHANCE_PAGE = "[locale]/[league]/team/[teamSlug]/chances/[outcome]/page.tsx";
const ROUND_PAGE = "[locale]/[league]/odds/[round]/page.tsx";

const rules = noindexCdnRules(true);
const sources = rules.headers.map((h) => h.source);
/** Which of the rules' patterns an address matches. */
const matching = (path: string) => sources.filter((source) => pathToRegexp(source).test(path));
const valuesOf = (source: string) => Object.fromEntries(rules.headers.find((h) => h.source === source)!.headers.map((h) => [h.key, h.value]));

/*
 * Choice F (#290): a club's chance pages and the round reports, both out of search, are rendered on request and kept
 * by the CDN instead of being stored as ISR pages. The headers must reach those pages and nothing else.
 */
describe("CDN-only noindex pages (choice F)", () => {
  it("is on, and easy to turn off: off adds no header", () => {
    assert.equal(CDN_ONLY_NOINDEX_PAGES, true);
    assert.deepEqual(noindexCdnRules(false), { headers: [] });
    assert.deepEqual(noindexCdnRules().headers.map((h) => h.source), [CHANCES_SOURCE, ROUND_SOURCE]);
  });

  it("a club's chance pages, every outcome in every language and league", () => {
    assert.deepEqual([...CHANCE_OUTCOMES], [...OUTCOMES], "the outcomes chancePages.ts knows");
    for (const locale of ["en", "pt", "es"]) for (const league of ["premier-league", "brasileirao", "championship"]) for (const outcome of OUTCOMES) {
      assert.deepEqual(matching(`/${locale}/${league}/team/arsenal/chances/${outcome}`), [CHANCES_SOURCE], `${locale} ${league} ${outcome}`);
    }
  });

  it("the round reports, in every language, and only the page: not its cards, not the hub or the hub's card", () => {
    for (const locale of ["en", "pt", "es"]) for (const round of [1, 3, 38, 120]) {
      assert.deepEqual(matching(`/${locale}/premier-league/odds/matchday-${round}`), [ROUND_SOURCE], `${locale} matchday-${round}`);
    }
    // Its address is matchday-{n} in every language (roundFromParam): another word is a 404 page, not a report.
    assert.equal(roundFromParam("matchday-3"), 3);
    assert.equal(roundFromParam("rodada-3"), undefined);
    for (const path of [
      "/en/premier-league/odds/matchday-3/movers-image",
      "/en/premier-league/odds/matchday-3/opengraph-image",
      "/pt/brasileirao/odds/matchday-3/movers-image",
      "/en/premier-league/odds/opengraph-image",
      "/en/premier-league/odds/twitter-image",
      "/en/premier-league/odds",
      "/en/odds",
      "/en/premier-league/team/arsenal",
      "/en/premier-league/team/arsenal/opengraph-image",
      "/en/premier-league/team/arsenal/chances/top-four",
      "/en/premier-league/team/arsenal/chances/title/opengraph-image",
      "/en/premier-league/chances/title",
      "/fr/premier-league/odds/matchday-3",
      "/fr/premier-league/team/arsenal/chances/title",
      "/en/premier-league/match/arsenal-vs-chelsea-2026-01-01",
      "/en/premier-league",
    ]) assert.deepEqual(matching(path), [], path);
  });

  it("the headers: public, kept by the CDN for the choice's time and stale window; browsers ask each time", () => {
    for (const [source, seconds, stale] of [[CHANCES_SOURCE, CHANCES_CDN_SECONDS, CHANCES_CDN_STALE_SECONDS], [ROUND_SOURCE, ROUND_CDN_SECONDS, ROUND_CDN_STALE_SECONDS]] as const) {
      const values = valuesOf(source);
      assert.equal(values["Cache-Control"], `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=${stale}`, source);
      assert.equal(values["Vercel-CDN-Cache-Control"], `max-age=${seconds}, stale-while-revalidate=${stale}`, source);
    }
    // As issue #290 set them: a chance page within the hour (fresher than its old 24-hour net), a report within a day.
    assert.deepEqual([CHANCES_CDN_SECONDS, CHANCES_CDN_STALE_SECONDS, ROUND_CDN_SECONDS, ROUND_CDN_STALE_SECONDS], [1800, 1800, 3600, 86_400]);
  });

  it("the pages agree with the choice: rendered on request, no ISR clock, nothing built ahead", () => {
    for (const page of [CHANCE_PAGE, ROUND_PAGE]) {
      const source = read(page);
      assert.equal(/^export const dynamic = "force-dynamic";$/m.test(source), CDN_ONLY_NOINDEX_PAGES, `${page}: dynamic`);
      assert.equal(/^export const revalidate = /m.test(source), !CDN_ONLY_NOINDEX_PAGES, `${page}: revalidate`);
      assert.doesNotMatch(source, /generateStaticParams/, page);
      // The [perf] cache-reads line still names the route.
      assert.match(source, page === CHANCE_PAGE ? /reportReads\("club-chances"\)/ : /reportReads\("odds-round"\)/);
    }
  });

  it("the pages still say noindex, follow, and next.config.ts adds the headers next to choice D's", () => {
    assert.equal(CLUB_CHANCE_PAGES_INDEXED, false);
    assert.match(read(CHANCE_PAGE), /CLUB_CHANCE_PAGES_INDEXED && text\.indexable \? \{\} : \{ robots: \{ index: false, follow: true \} \}/);
    assert.match(read(ROUND_PAGE), /indexing === "noindex" \|\| !loaded\.report\.previous \? \{ robots: \{ index: false, follow: true \} \}/);
    const config = readFileSync(new URL("../../next.config.ts", import.meta.url), "utf8");
    assert.match(config, /const noindex = noindexCdnRules\(\);/);
    assert.match(config, /\.\.\.settled\.headers,\n\s+\.\.\.noindex\.headers,/);
  });
});

describe("links to noindex chance pages and round reports say nofollow (#290)", () => {
  it("a club's chance pages: nofollow while they're out of search, a plain link were they indexed", () => {
    assert.equal(chanceLinkRel(), "nofollow");
    assert.equal(chanceLinkRel(false), "nofollow");
    assert.equal(chanceLinkRel(true), undefined);
  });

  it("round reports: nofollow unless the round is indexable (none while ODDS_ARCHIVE_INDEXED_ROUNDS is 0)", () => {
    assert.equal(ODDS_ARCHIVE_INDEXED_ROUNDS, 0);
    for (let round = 1; round <= 12; round++) {
      const at = { round, latestRound: 12, first: round === 1 };
      assert.equal(reportLinkRel(at), reportIndexing(at) === "indexed" ? undefined : "nofollow", `round ${round}`);
      assert.equal(reportLinkRel(at), "nofollow", `round ${round}: none indexable today`);
    }
  });

  it("each link to those pages sets its rel; the links themselves stay", () => {
    const club = read("[locale]/[league]/team/[teamSlug]/page.tsx");
    assert.match(club, /<IntentLink href=\{clubChancePath\(team\.page!, c\.outcome\)\} rel=\{chanceLinkRel\(\)\}/);
    assert.match(read(CHANCE_PAGE), /href=\{clubChancePath\(team\.page!, o\)\}\n\s+rel=\{chanceLinkRel\(\)\}/);
    const race = readFileSync(new URL("../components/ChanceRace.tsx", import.meta.url), "utf8");
    assert.match(race, /rel=\{link === "chance" \? chanceLinkRel\(\) : undefined\}/);
    const list = readFileSync(new URL("../components/ChanceRaceList.tsx", import.meta.url), "utf8");
    assert.equal([...list.matchAll(/<IntentLink href=\{href\} rel=\{rel\}/g)].length, 2, "both race layouts");
    const report = readFileSync(new URL("../components/OddsReportView.tsx", import.meta.url), "utf8");
    assert.match(report, /href=\{reportPath\(league, s\.round\)\}\n\s+rel=\{rel\}/);
    assert.match(report, /const rel = reportLinkRel\(\{ round: s\.round, latestRound: loaded\.latestRound, first: s\.round === report\.all\[0\]\?\.round \}\);/);
  });
});
