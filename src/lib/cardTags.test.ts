import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LEAGUES } from "../config/leagues.ts";
import type { Fixture } from "../engine/types.ts";
import { archiveTag } from "./archiveTag.ts";
import { CARD_CACHE_HEADERS, cardTag } from "./cardCache.ts";
import { cardSnapshotKey, CARD_SNAPSHOT_KEEP_SECONDS, snapshotCache, snapshotDay } from "./cardSnapshot.ts";
import { hasClubPages } from "./clubs.ts";
import type { LeagueData } from "./leagueData.ts";
import { publishedTag } from "./publishedData.ts";
import { announcePublications, expireArchives, refreshLeagues } from "./refreshRun.ts";
import { matchSettledTag } from "./settledMatch.ts";
import { dataTag, outlookTag, runTag } from "./sharedOutlook.ts";

/*
 * The cards are decoupled from the refresh job (src/lib/cardSnapshot.ts): a
 * league whose results changed still has its data and outlook tags expired at
 * once (its table, club pages and in-window match pages are rebuilt on their
 * next visit, as before), and a corrected settled game its settled match
 * pages, but no run, publication or archive correction ever expires a card
 * tag: a card follows when its snapshot is next taken (within a day), and
 * the CDN keeps it three days on top.
 */

const now = Date.parse("2026-11-09T12:07:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const game = (id: number, kickoff: number, result: Fixture["result"] = null): Fixture => ({ id, matchday: 1, utcDate: new Date(kickoff).toISOString(), homeId: 1, awayId: 2, result });
const data = (fixtures: Fixture[]): LeagueData => ({ teams: [], fixtures, season: "2026/27", seasonKey: "PL:espn:2026", seasonYear: 2026, source: "live", provider: "espn" });
const isCardTag = (tag: string) => tag.startsWith("card:");

describe("cards and the refresh job", () => {
  it("every league's results changed (a settled game corrected too): table and match tags expired, no card tag", async () => {
    const expired: string[] = [];
    // A game played ten days ago (a settled match page) whose score was corrected, and one played three hours ago.
    const before = data([game(1, now - 10 * DAY, { home: 1, away: 0 }), game(2, now - 3 * HOUR), game(3, now + 2 * DAY)]);
    const after = data([game(1, now - 10 * DAY, { home: 1, away: 1 }), game(2, now - 3 * HOUR, { home: 2, away: 1 }), game(3, now + 2 * DAY)]);
    const result = await refreshLeagues({ full: true }, { expire: (tag) => expired.push(tag), now, cached: async () => before, fresh: async () => after, scoreboard: async () => [] });
    // First-party leagues (their own data, no feed) are never checked: every other league with club pages is.
    const domestic = LEAGUES.filter((l) => hasClubPages(l) && !l.firstParty).map((l) => l.code);
    assert.deepEqual([...result.refreshed].sort(), [...domestic].sort());
    for (const code of domestic) {
      assert.ok(expired.includes(dataTag(code)), `${code}: its data tag (table, club and match pages)`);
      assert.ok(expired.includes(outlookTag(code)), `${code}: its outlook tag`);
      assert.ok(expired.includes(matchSettledTag(code)), `${code}: its settled match pages, for the correction`);
      assert.ok(!expired.includes(cardTag(code)), `${code}: never its card tag`);
    }
    assert.deepEqual(expired.filter(isCardTag), []);
    // Exactly the tags it expired before cards had their own: nothing new, nothing less. The continental competitions,
    // checked in the same run since #285, have their data and outlook tags expired too (no settled match pages of
    // their own, no card tag).
    const continental = LEAGUES.filter((l) => l.continental && l.espn && !l.firstParty).map((l) => l.code);
    assert.deepEqual([...result.continental.refreshed].sort(), [...continental].sort());
    assert.deepEqual(new Set(expired), new Set([...domestic.flatMap((c) => [dataTag(c), outlookTag(c), matchSettledTag(c)]), ...continental.flatMap((c) => [dataTag(c), outlookTag(c)])]));
  });

  it("a publication and an archive correction expire their own tags, no card tag", async () => {
    const expired: string[] = [];
    await announcePublications("snapshots:PL,xg:BSA", { expire: (tag) => expired.push(tag), source: undefined });
    expireArchives("all", (tag) => expired.push(tag));
    assert.ok(expired.includes(publishedTag("snapshots", "PL")) && expired.includes(publishedTag("xg", "BSA")) && expired.includes(archiveTag("PL")));
    assert.deepEqual(expired.filter(isCardTag), []);
  });

  it("a card tag is its own: no page, data or run entry carries it", () => {
    for (const code of LEAGUES.map((l) => l.code)) {
      const tag = cardTag(code);
      assert.equal(tag, `card:${code}`);
      for (const other of [dataTag(code), outlookTag(code), runTag(code), matchSettledTag(code), archiveTag(code), publishedTag("snapshots", code), publishedTag("xg", code)]) {
        assert.notEqual(tag, other);
      }
    }
  });

  it("a snapshot is taken again each UTC day and kept for that day and the next (yesterday's stands in)", () => {
    const day = snapshotDay(now);
    assert.equal(snapshotDay(now + 11 * HOUR), day, "the same UTC day");
    assert.equal(snapshotDay(Date.parse("2026-11-10T00:00:00Z")), day + 1, "a new day at midnight UTC");
    const env = { VERCEL_ENV: "production" };
    assert.notDeepEqual(cardSnapshotKey(["club", "PL", "arsenal", "en"], day, env), cardSnapshotKey(["club", "PL", "arsenal", "en"], day + 1, env));
    assert.notDeepEqual(cardSnapshotKey(["club", "PL", "arsenal", "en"], day, env), cardSnapshotKey(["club", "PL", "arsenal", "pt"], day, env));
    assert.equal(CARD_SNAPSHOT_KEEP_SECONDS, 2 * 86400);
  });

  it("a card drawn from yesterday's snapshot (from before new results) is kept briefly, never days or for good", () => {
    const header = (cache: keyof typeof CARD_CACHE_HEADERS) => CARD_CACHE_HEADERS[cache]["Cache-Control"];
    // A live card (a club, an upcoming game, the latest report) and a final one (a played game, a past round, movers).
    for (const wanted of ["live", "final"] as const) {
      assert.equal(snapshotCache("yesterday", wanted), "brief");
      assert.equal(header(snapshotCache("yesterday", wanted)), "public, max-age=300, s-maxage=300");
      assert.equal(snapshotCache("today", wanted), wanted, "today's snapshot: as the card's kind asks");
      assert.equal(snapshotCache("taken", wanted), wanted, "a snapshot just taken: as the card's kind asks");
    }
    assert.match(header(snapshotCache("today", "live")), /s-maxage=259200/);
    assert.doesNotMatch(header(snapshotCache("yesterday", "final")), /s-maxage=31536000/, "a played game from yesterday's snapshot is never kept for good");
  });
});
