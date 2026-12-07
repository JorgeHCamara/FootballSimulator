import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { CDN_ONLY_SETTLED_PAGES, SETTLED_CDN_SECONDS, SETTLED_CDN_STALE_SECONDS, SETTLED_MATCH_DAYS } from "./costChoices.ts";
import { dateOnOrBefore, SETTLED_CACHE_CONTROL, settledCdnRules, settledCutoff, SETTLED_ROUTE } from "./settledCdn.ts";
import { settleTime } from "./settledMatch.ts";

// Next's own matcher for a config's `source`, the one that decides which addresses a rewrite and a header apply to.
const PATH_TO_REGEXP: string = "next/dist/compiled/path-to-regexp/index.js";
const pathToRegexpModule = (await import(PATH_TO_REGEXP)) as unknown as { pathToRegexp?: (path: string) => RegExp; default?: { pathToRegexp: (path: string) => RegExp } };
const pathToRegexp = (pathToRegexpModule.pathToRegexp ?? pathToRegexpModule.default!.pathToRegexp) as (path: string) => RegExp;

const DAY = 86_400_000;
const now = Date.parse("2026-12-06T09:00:00Z");
const rules = settledCdnRules(now, true);
const matcher = pathToRegexp(rules.rewrites[0]!.source);
const matches = (path: string) => matcher.test(path);
const on = (days: number) => new Date(now + days * DAY).toISOString().slice(0, 10);
const page = (date: string, locale = "en", league = "premier-league") => `/${locale}/${league}/match/arsenal-vs-chelsea-${date}`;

/*
 * Choice D (#222): settled games' match pages are rendered on request and kept by the CDN, not stored as ISR pages.
 * The rules next.config.ts adds must select old finished games only: never an upcoming, a live or an in-window page.
 */
describe("CDN-only settled match pages (choice D)", () => {
  it("is on in this PR, and easy to turn off: off adds no rewrite and no header", () => {
    assert.equal(CDN_ONLY_SETTLED_PAGES, true);
    assert.deepEqual(settledCdnRules(now, false), { rewrites: [], headers: [] });
    assert.equal(settledCdnRules(now).rewrites.length, 1);
    assert.equal(settledCdnRules(now).headers.length, 1);
  });

  it("selects an address dated on or before the cutoff, in every language and league, and no other", () => {
    const cutoff = settledCutoff(now);
    assert.equal(cutoff, on(-(SETTLED_MATCH_DAYS + 2)));
    for (const locale of ["en", "pt", "es"]) for (const league of ["premier-league", "brasileirao"]) {
      assert.equal(matches(page(cutoff, locale, league)), true, `${locale} ${league}: the cutoff day`);
      assert.equal(matches(page(on(-30), locale, league)), true, `${locale} ${league}: a month ago`);
    }
    assert.equal(matches(page("2025-08-16")), true, "last season");
    for (const days of [-(SETTLED_MATCH_DAYS + 1), -SETTLED_MATCH_DAYS, -3, 0, 1, 5, 7, 30]) assert.equal(matches(page(on(days))), false, `${days} days: still an ISR page`);
    // Its other pages and languages, and what isn't a match page, are left alone.
    for (const path of [`${page(cutoff)}/impact`, `${page(cutoff)}/opengraph-image`, `/en/premier-league/team/arsenal-${cutoff}`, "/fr/premier-league/match/a-vs-b-2025-01-01", "/en/premier-league/match/a-vs-b", `/en/premier-league/odds/matchday-3`]) assert.equal(matches(path), false, path);
  });

  it("the boundary follows the date as a date: month and year ends, a cutoff early in a month or a year", () => {
    for (const cutoff of ["2026-12-01", "2026-12-31", "2026-01-01", "2027-03-15", "2026-02-28", "2020-01-01", "2026-10-09"]) {
      const re = new RegExp(`^${dateOnOrBefore(cutoff)}$`);
      let date = Date.parse("2019-12-25T00:00:00Z");
      for (; date < Date.parse("2028-01-05T00:00:00Z"); date += 17 * DAY) {
        const day = new Date(date).toISOString().slice(0, 10);
        assert.equal(re.test(day), day <= cutoff && day >= "2020-01-01", `${day} against ${cutoff}`);
      }
      assert.equal(re.test(cutoff), true, `${cutoff} itself`);
      assert.equal(re.test(new Date(Date.parse(cutoff) + DAY).toISOString().slice(0, 10)), false, "the next day");
    }
  });

  it("every selected game is settled by the time it can be visited (settleTime), whenever the config was loaded", () => {
    const cutoff = settledCutoff(now);
    // The config loads at `now`; a request any time later.
    assert.ok(settleTime(page(cutoff)) <= now + DAY, `the cutoff's own game settles by ${new Date(settleTime(page(cutoff))).toISOString()}`);
    assert.ok(settleTime(`a-vs-b-${cutoff}`) < now, "already settled when the config loads");
  });

  it("serves them from the rewrite's sibling route, whose address keeps the language and league", () => {
    const [rewrite] = rules.rewrites;
    assert.equal(rewrite!.destination, `/:locale/:league/${SETTLED_ROUTE}/:matchSlug`);
    assert.equal(rules.headers[0]!.source, rewrite!.source, "the header applies to the same addresses");
  });

  it("the header: public, the CDN keeps it for days, a stale window; browsers ask each time", () => {
    assert.equal(SETTLED_CACHE_CONTROL, `public, max-age=0, s-maxage=${SETTLED_CDN_SECONDS}, stale-while-revalidate=${SETTLED_CDN_STALE_SECONDS}`);
    assert.ok(SETTLED_CDN_SECONDS >= 86_400 * 2, "on the order of days");
    assert.match(SETTLED_CACHE_CONTROL, /^public, max-age=0, s-maxage=\d{5,}/);
    const values = Object.fromEntries(rules.headers[0]!.headers.map((h) => [h.key, h.value]));
    assert.equal(values["Cache-Control"], SETTLED_CACHE_CONTROL);
    assert.equal(values["Vercel-CDN-Cache-Control"], `max-age=${SETTLED_CDN_SECONDS}, stale-while-revalidate=${SETTLED_CDN_STALE_SECONDS}`);
  });

  it("a correction reaches a page within the CDN's lifetime: the shortest the owner can live with is kept modest", () => {
    // Documented in costChoices.ts: a corrected score shows within s-maxage (and one more view). Not a week or a month.
    assert.ok(SETTLED_CDN_SECONDS <= 7 * 86_400);
  });

  it("the sibling route renders on request (no ISR page), and the match page itself keeps its ISR lifetime", () => {
    const route = readFileSync(new URL(`../app/[locale]/[league]/${SETTLED_ROUTE}/[matchSlug]/page.tsx`, import.meta.url), "utf8");
    assert.match(route, /export const dynamic = "force-dynamic"/);
    assert.doesNotMatch(route, /export const revalidate|generateStaticParams/);
    const match = readFileSync(new URL("../app/[locale]/[league]/match/[matchSlug]/page.tsx", import.meta.url), "utf8");
    assert.match(match, /export const revalidate = 2592000/);
    assert.doesNotMatch(match, /force-dynamic/);
  });
});
