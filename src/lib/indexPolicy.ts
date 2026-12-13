/*
 * Which match pages search engines are pointed at (indexable, in the sitemap,
 * linked from club pages), and which load but say `noindex, follow`.
 *
 * A match page is a templated prediction or result. Thousands of them far from
 * today read as scaled, auto-generated content, so only the games around now
 * are indexable: the site is judged on its hubs, club, Chances and odds pages.
 * The cut is made with robots meta and the sitemap, never robots.txt: a search
 * engine has to crawl a page to see its noindex, and `follow` keeps its links
 * counting.
 *
 * One window, used by the match page's metadata, the club pages' fixture links
 * and (a day tighter on the past side: SITEMAP_PAST_DAYS) the sitemap.
 */

import { HOME_LEAGUES, type LeagueConfig } from "../config/leagues.ts";
import { realChampion, tieCounts } from "../engine/playoffs.ts";
import type { Fixture } from "../engine/types.ts";
import type { LeagueData } from "./leagueData.ts";

const DAY = 86_400_000;

/**
 * Days after kick-off a match page stays indexable. 7: last weekend's results
 * stay findable through the following week, and it matches SETTLED_MATCH_DAYS
 * (src/lib/costChoices.ts), so a game leaves the index as its page becomes a
 * frozen record. Shorter (e.g. 3) would noindex last weekend's games by Friday;
 * the old 30 kept a month of stale results in the index.
 */
export const INDEX_PAST_DAYS = 7;

/**
 * Days before kick-off a match page is indexable. 7: covers a typical matchweek
 * (Monday searches for Saturday). 3 would drop mid-week searches for the
 * weekend; 14 (the old value) leaves a second week of thin previews in the index.
 */
export const INDEX_NEXT_DAYS = 7;

/**
 * Is a game (by its kick-off, not its address's local date) inside the window
 * search engines are pointed at? Inclusive at both ends: exactly
 * INDEX_PAST_DAYS after kick-off, or exactly INDEX_NEXT_DAYS before, is inside.
 */
export const inIndexWindow = (utcDate: string, now = Date.now()) => {
  const time = Date.parse(utcDate);
  return time >= now - INDEX_PAST_DAYS * DAY && time <= now + INDEX_NEXT_DAYS * DAY;
};

/**
 * A club's chance pages (/{league}/team/{club}/chances/{outcome}): out of
 * search. Short and templated, they mostly repeat the club page, so they read
 * as near-duplicate, low-value content (AdSense review, Nov 2026). They still
 * load for visitors and stay linked from the club and league chance pages,
 * but say `noindex, follow` in every language and aren't in the sitemap. A
 * league's chance pages (/{league}/chances/{outcome}) are gone (issue #171):
 * their races are in the league page's Chances view, and their old addresses
 * are sent there for good (308, next.config.ts).
 */
export const CLUB_CHANCE_PAGES_INDEXED = false;

/** The `rel` of an internal link to a club's chance page (#290): "nofollow" while those pages are out of search. */
export const chanceLinkRel = (enabled = CLUB_CHANCE_PAGES_INDEXED): "nofollow" | undefined => (enabled ? undefined : "nofollow");

/**
 * Past-round odds reports (/{league}/odds/matchday-{n}) that stay indexable: the rounds just before a league's
 * latest. Every archived report is the same template with other numbers ("X won 2–0 at Y, and their title
 * chances rose from 18% to 30%"), so hundreds of them read as scaled, auto-generated pages (AdSense review,
 * Dec 2026: "low value content"). 0 (issue #171, Dec 2026): only the latest report is in search, as
 * /{league}/odds, and it moves by itself when a new round's snapshot is published. It was 2 (#165), which still
 * left ~300 near-identical reports in the sitemap. The older ones still load and stay linked from the latest
 * report and the hub, but say `noindex, follow` and leave the sitemap.
 */
export const ODDS_ARCHIVE_INDEXED_ROUNDS = 0;

/**
 * What a round's report page tells search engines, from its round and its season's latest:
 * - "latest": the latest round's own page is the same report as /{league}/odds, so it points its canonical
 *   (and hreflang) there and stays out of the sitemap;
 * - "indexed": one of the ODDS_ARCHIVE_INDEXED_ROUNDS rounds before it (none while that is 0);
 * - "noindex": older (or from another season), or the season's first report (no changes to show).
 * The same in every language.
 */
export function reportIndexing({ round, latestRound, first }: { round: number; latestRound: number; first: boolean }): "latest" | "indexed" | "noindex" {
  if (round === latestRound) return "latest";
  if (first || round > latestRound || round < latestRound - ODDS_ARCHIVE_INDEXED_ROUNDS) return "noindex";
  return "indexed";
}

/**
 * The `rel` of an internal link to a round's report (#290, as #222 did for match pages): "nofollow" unless that
 * round's page is indexable ("indexed" above). The latest round's own page is the /odds page's twin and the rest say
 * `noindex, follow`, so the crawl is not sent through the archive; the links stay as they are for visitors.
 */
export const reportLinkRel = (round: { round: number; latestRound: number; first: boolean }): "nofollow" | undefined => (reportIndexing(round) === "indexed" ? undefined : "nofollow");

/** The rounds whose report pages go in the sitemap (sorted rounds of a season, the first its first report). */
export const sitemapReportRounds = (rounds: readonly number[]): number[] => {
  const latestRound = rounds.at(-1);
  return latestRound === undefined ? [] : rounds.filter((round, i) => reportIndexing({ round, latestRound, first: i === 0 }) === "indexed");
};

/**
 * Match pages (/{league}/match/{slug}): out of search for now. After Google dropped the site on 12 Nov 2026
 * ("Crawled, currently not indexed": a quality verdict, not a block), Search Console showed match pages brought
 * 10 clicks from 502 impressions in ten days, about 2% of the traffic, while ~1,500 of them (three languages) made
 * up a third of the sitemap: templated predictions that read as scaled content. So every match page says
 * `noindex, follow` and leaves the sitemap; it still loads and stays linked (club pages, fixtures). The 7-day
 * window above still sets which games club pages link to, and is what comes back if this is turned on again.
 */
export const MATCH_PAGES_INDEXED = false;

/** Is a match page indexable (its metadata and the sitemap)? Only while match pages are, and inside the window. */
export const matchPageIndexed = (utcDate: string, now = Date.now(), enabled = MATCH_PAGES_INDEXED) => enabled && inIndexWindow(utcDate, now);

/**
 * The `rel` of an internal link to a match page (#222): "nofollow" while that page is noindex (all of them while
 * MATCH_PAGES_INDEXED is off, else those outside the window), none for an indexable one. The link stays as visible and
 * clickable as ever, with the same text and address: only the crawl is told not to spend itself on pages that say
 * `noindex, follow`, which links to hundreds of thousands of other noindex pages. The match page itself keeps its
 * robots meta, and robots.txt is untouched.
 */
export const matchLinkRel = (utcDate: string, now = Date.now(), enabled = MATCH_PAGES_INDEXED): "nofollow" | undefined => (matchPageIndexed(utcDate, now, enabled) ? undefined : "nofollow");

/**
 * The ids of the games whose match pages are indexable (matchPageIndexed): a simulator's fixture list links the rest
 * nofollow. Empty while MATCH_PAGES_INDEXED is off, so it costs nothing in the page's data.
 */
export const indexedMatchIds = (fixtures: readonly Pick<Fixture, "id" | "utcDate">[], now = Date.now(), enabled = MATCH_PAGES_INDEXED): number[] => (enabled ? fixtures.filter((f) => matchPageIndexed(f.utcDate, now, enabled)).map((f) => f.id) : []);

/**
 * The leagues whose club pages stay indexable: the home page's leagues (HOME_LEAGUES in src/config/leagues.ts:
 * the Premier League, Championship, La Liga, Bundesliga, Serie A, Ligue 1, Primeira Liga, Brasileirão and MLS),
 * the clubs most searched for and with the most to show (European places, title races, a full season of data).
 * Every other club page (about 500 of ~700) says `noindex, follow` and leaves the sitemap, but stays linked from
 * its league's table. Club pages brought 17 clicks from 1,836 impressions before the drop (Search Console,
 * 2–11 Nov 2026). With these, the sitemap stays near 1,200 addresses in three languages (under the 1,500 aimed at).
 */
export const INDEXED_CLUB_LEAGUES: readonly string[] = HOME_LEAGUES;

/** Is a league's club pages indexable (the club page's metadata and the sitemap, so they can't drift)? */
export const clubPagesIndexed = (leagueCode: string) => INDEXED_CLUB_LEAGUES.includes(leagueCode);

/** A tie's clubs, either way round ("12-31"). */
const pairKey = (f: Pick<Fixture, "homeId" | "awayId">) => [f.homeId, f.awayId].sort((a, b) => a - b).join("-");

/**
 * Is a league's season settled: every league game of the current season played, and the play-off the page models
 * (the MLS Cup, a promotion play-off, Série C's final) over? Then its club pages and latest odds report only say
 * "no games left" and 0% or 100% (thin pages: AdSense review, Dec 2026, issue #176), so they leave search (see
 * clubPageIndexed; the odds page and the sitemap for the report). It reads only the season's own data: once the next season's data is live
 * (leagueData.ts's rollover: its first games not yet played), they're indexable again with no change here.
 *
 * The play-off is over once the feed has listed a game of every one of its ties (tieCounts: the bracket's size)
 * and the last of them is decided (realChampion): between the semi-finals and the final being listed, the last game
 * played is a semi-final and a tie is still missing. When the data can't tell, the answer is "not settled" (the
 * pages stay as they were): a play-off with no games listed (one that wasn't held, Serie B's when 3rd is clear,
 * isn't told from one not started), and a promotion path (Primera B: its final and play-off are its own data).
 */
export function seasonSettled(league: Pick<LeagueConfig, "playoff" | "promotionPath">, data: Pick<LeagueData, "fixtures" | "postseason">): boolean {
  if (!data.fixtures.length || data.fixtures.some((f) => !f.result)) return false;
  if (league.promotionPath) return false;
  if (!league.playoff) return true;
  const games = data.postseason ?? [];
  if (!games.length || games.some((f) => !f.result)) return false;
  const ties = tieCounts(league.playoff).reduce((a, b) => a + b, 0);
  return new Set(games.map(pairKey)).size >= ties && realChampion(games) !== null;
}

/** Is a club page indexable: its league's clubs are (clubPagesIndexed) and its season isn't settled? Its metadata and the sitemap. */
export const clubPageIndexed = (league: Pick<LeagueConfig, "code" | "playoff" | "promotionPath">, data: Pick<LeagueData, "fixtures" | "postseason">) =>
  clubPagesIndexed(league.code) && !seasonSettled(league, data);

