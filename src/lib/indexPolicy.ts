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

import { HOME_LEAGUES } from "../config/leagues.ts";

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
export const matchPageIndexed = (utcDate: string, now = Date.now()) => MATCH_PAGES_INDEXED && inIndexWindow(utcDate, now);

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
