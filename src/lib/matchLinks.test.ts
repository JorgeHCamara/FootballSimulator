import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { getLeagueByCode } from "../config/leagues.ts";
import type { Fixture, Team } from "../engine/types.ts";
import { leagueOutlook } from "./clubOutlook.ts";
import { withClubPages } from "./clubs.ts";
import { INDEX_NEXT_DAYS, INDEX_PAST_DAYS, indexedMatchIds, MATCH_PAGES_INDEXED, matchLinkRel, matchPageIndexed } from "./indexPolicy.ts";
import type { LeagueData } from "./leagueData.ts";
import { leagueNextRound, roundGameData, type RoundGame } from "./nextRound.ts";

const DAY = 86_400_000;
const now = Date.parse("2026-12-06T12:00:00Z");
const at = (days: number) => new Date(now + days * DAY).toISOString();

/*
 * Internal links to noindex match pages say rel="nofollow" (#222): the pages say `noindex, follow`, so every link on
 * them was crawled, and there are thousands of them. A link to an indexable match page doesn't, and the text, the
 * address and the way to click it are the same.
 */
describe("links to match pages: nofollow while the page is noindex", () => {
  it("with match pages indexed: out of the window nofollow, inside it a plain link, the edges inside", () => {
    for (const days of [INDEX_NEXT_DAYS + 0.01, 30, -INDEX_PAST_DAYS - 0.01, -90]) assert.equal(matchLinkRel(at(days), now, true), "nofollow", `${days} days`);
    for (const days of [0, 1, 6.9, INDEX_NEXT_DAYS, -3, -INDEX_PAST_DAYS]) assert.equal(matchLinkRel(at(days), now, true), undefined, `${days} days`);
  });

  it("the same rule as the page's own robots meta and the sitemap (matchPageIndexed)", () => {
    for (const days of [-30, -8, -7, -1, 0, 5, 7, 8, 40]) {
      for (const enabled of [true, false]) assert.equal(matchLinkRel(at(days), now, enabled) === undefined, matchPageIndexed(at(days), now, enabled), `${days} days, ${enabled}`);
    }
  });

  it("as match pages are noindex today (MATCH_PAGES_INDEXED off), every link to one is nofollow, in the window too", () => {
    assert.equal(MATCH_PAGES_INDEXED, false);
    for (const days of [-30, -3, 0, 3, 30]) assert.equal(matchLinkRel(at(days), now), "nofollow", `${days} days`);
  });

  it("a simulator's fixture list follows only the indexable games: none while they're off, the window's when on", () => {
    const fixtures = [-30, -3, 0, 3, 30].map((days, i) => ({ id: i + 1, utcDate: at(days) }));
    assert.deepEqual(indexedMatchIds(fixtures, now), [], "nothing in the page's data while match pages are noindex");
    assert.deepEqual(indexedMatchIds(fixtures, now, true), [2, 3, 4]);
  });

  it("the next-up rows carry the flag in the data they send (an eighth element), none for an indexable page", () => {
    const pl = getLeagueByCode("PL")!;
    const snap = JSON.parse(readFileSync(new URL("./testdata/pl-2026-27-md9.json", import.meta.url), "utf8")) as { teams: Team[]; fixtures: Fixture[] };
    const data: LeagueData = { teams: withClubPages(pl, snap.teams), fixtures: snap.fixtures, season: "2026/27", seasonKey: "PL:2026", seasonYear: 2026, source: "live" };
    const outlook = leagueOutlook(pl, data, 300)!;
    const first = data.fixtures.filter((f) => !f.result).sort((a, b) => a.utcDate.localeCompare(b.utcDate))[0]!;
    const next = leagueNextRound(pl, data, outlook, Date.parse(first.utcDate) - 3_600_000)!;
    assert.ok(next.games.length > 0);
    for (const game of next.games) {
      assert.equal(game.nofollow, true, "a match page, noindex now");
      const row = roundGameData(game);
      assert.equal(row.length, 8);
      assert.equal(row[6], game.href, "the same address");
      assert.equal(row[7], 1);
    }
    const plain: RoundGame = { ...next.games[0]! };
    delete plain.nofollow;
    assert.equal(roundGameData(plain).length, 7, "an indexable one sends nothing more");
  });
});

/** Every file under src that draws a link to a match page by building its address (matchPath). */
function linkSites(dir = join(import.meta.dirname, ".."), found: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) linkSites(path, found);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && /\bmatchPath\(/.test(readFileSync(path, "utf8"))) found.push(path);
  }
  return found;
}

describe("every link to a match page is decided, none forgotten", () => {
  it("each file that builds a match page's address either sets the link's rel or is on the list that doesn't link", () => {
    // Addresses that are data, not links (the simulator's matchPage goes to FixtureList, which takes matchRel).
    const notLinks = ["lib/matches.ts", "lib/matchSlug.ts", "lib/homeHub.ts"];
    for (const path of linkSites()) {
      const rel = relative(join(import.meta.dirname, ".."), path).split(sep).join("/");
      if (notLinks.some((n) => rel.endsWith(n))) continue;
      const source = readFileSync(path, "utf8");
      assert.match(source, /matchLinkRel|nofollow|matchRel|indexedMatches/, `${rel} links to match pages: say whether the link is nofollow`);
    }
  });
});

describe("what #222 must not touch", () => {
  const hash = (path: string) => createHash("sha256").update(readFileSync(new URL(`../${path}`, import.meta.url))).digest("hex");

  it("robots.txt and ads.txt are as they were (the cut is made with link rel and robots meta, never robots.txt)", () => {
    assert.equal(hash("app/robots.ts"), "b1e9cf86617679a9056f4c6c28d0e30b7800065e3cca48e2ac49aaf2e8caeceb");
    assert.equal(hash("app/ads.txt/route.ts"), "d82b25ceb687964717006a6d21fc0eeeeca0029d89e98a463b47dc7e0c726642");
  });

  it("the match page keeps `noindex, follow`", () => {
    const page = readFileSync(new URL("../app/[locale]/[league]/match/[matchSlug]/page.tsx", import.meta.url), "utf8");
    assert.match(page, /robots: \{ index: false, follow: true \}/);
  });
});
