/*
 * Ways to spend less on Vercel that cost freshness, each a constant here (choice E, the cups, is below).
 * Choices A and B were turned on by Jorge on 2026-11-15; turning one off again
 * needs nothing else (the tests that pin the clocks read these constants).
 *
 * CHOICE A, LONGER_SAFETY_NET: the safety net under the refresh job, from
 * six hours to 24, when REVALIDATE_TOKEN is set (the job is what brings new
 * results in; without the token nothing changes: the data and its pages
 * refresh hourly as before). What changes when it's on:
 * - the league, club, match and chance pages, the home page and the quiz are
 *   rebuilt on their own every 24 hours at most instead of six (a page is
 *   rebuilt at once when the job expires its league's tags, as before: a
 *   result, a moved game, a correction it sees);
 * - a league's kept ESPN data (keptEspn) and the published snapshots and xG
 *   (readPublished) are kept 24 hours instead of six.
 * Saves the rebuilds of pages whose league didn't change all day, and their
 * ISR writes. Costs: if the GitHub job stops running, pages can be up to 24
 * hours stale instead of six; a publication the job doesn't announce (a run
 * that fails before its last step) shows up to 24 hours later. The
 * continental competitions' data is kept 24 hours too: the job keeps it and,
 * while one of their games is near, checks it as a league's (#285); what
 * only a periodic check would see refreshes daily (the cups' draws have their
 * own choice, E). The quiz still turns at midnight
 * UTC, and a game due within a day keeps its match page on six hours.
 * The pages' own `revalidate` exports are 86400 for this: Next only takes a
 * literal there, and a page follows the shortest-lived entry it reads, so with
 * the choice off every one of them reads an entry kept six hours on every
 * render (the outlook marker, or pageClock for a page that shows no outlook or
 * may load no league: src/lib/sharedOutlook.ts) and stays at six, as before.
 *
 * CHOICE B, SLOWER_IDLE_TURN: a league with no game near is checked against
 * ESPN on one run in 12 (every six hours) instead of one in six (three
 * hours). Saves half of the idle leagues' season downloads and their
 * data-cache reads. Costs: what only the periodic check sees (a fixture added
 * or moved outside the active window, a points deduction, a correction later
 * than six hours after kick-off, new groups, the season's rollover) takes up
 * to six hours to show, twelve if a run is missed, instead of three and six.
 * Results, live scores and anything around a game's kick-off are unchanged.
 */

/** Choice A: a 24-hour safety net under the refresh job instead of six hours (see above). On: Jorge's decision of 2026-11-15. */
export const LONGER_SAFETY_NET = true;

/** Choice B: idle leagues checked every six hours instead of three (see above). On: Jorge's decision of 2026-11-15. */
export const SLOWER_IDLE_TURN = true;

/** The safety net under the refresh job, without choice A. */
export const SAFETY_NET_SECONDS = 21600;
/** …and with it. */
export const LONG_SAFETY_NET_SECONDS = 86400;

/**
 * How long a page that the refresh job keeps fresh may go without being
 * rebuilt (seconds), and how long the entries it reads are kept: six hours,
 * or 24 with choice A and the job on (REVALIDATE_TOKEN set).
 */
export function safetyNetSeconds(env: Record<string, string | undefined> = process.env, longer: boolean = LONGER_SAFETY_NET): number {
  return longer && env.REVALIDATE_TOKEN ? LONG_SAFETY_NET_SECONDS : SAFETY_NET_SECONDS;
}

/** An idle league's periodic check: one run in this many (runs are 30 minutes apart). */
export const periodicRuns = (slower: boolean = SLOWER_IDLE_TURN) => (slower ? 12 : 6);

/*
 * CHOICE E, DAILY CUPS (Jorge, issue #241, 2026-12-09): a cup's draw (its ties, results and clubs as ESPN gives them,
 * src/lib/cupData.ts) is kept 24 hours instead of one, when REVALIDATE_TOKEN is set. Every entry tagged `cup:{code}`
 * follows it (the cup's own pages, the clubs' My World start, the berths read from it). What brings a new result in is
 * the refresh job (/api/revalidate/leagues, refreshCups in src/lib/refreshRun.ts): while one of a cup's games is near,
 * under way or just over it checks the cup's scoreboard against the cached draw and, only when the draw or a result
 * changed, expires the cup's tag at once, so a result shows within one run (30 minutes), as a league's does.
 * Without the token nothing changes: the draw is kept an hour and the pages refresh hourly.
 * Costs: a draw made, or a game moved, while none of the cup's games is near is shown when the next game's window
 * opens or at the latest after 24 hours; and if the job stops running, a cup can be up to 24 hours stale.
 * Saves the cup's hourly ESPN download (the season's scoreboard, up to 1.5 MB, twice for a split season) and the
 * rebuilds of its pages, in every hour in which nothing changed.
 */
export const DAILY_CUPS = true;

/** A cup's draw without choice E, or without the job's token. */
export const CUP_DRAW_SECONDS = 3600;
/** …and with both: a day. */
export const LONG_CUP_DRAW_SECONDS = 86400;

/**
 * A club page that couldn't show every game it may have in another competition (#273): one of those competitions'
 * kept data isn't in the data cache yet (a page read it cache-only, clubOtherGames), or a fixed tie its results have
 * decided isn't in the kept draw yet, or the kept draw is behind the clock for the club (#275: its own game is over and
 * has no result). Such a page is kept this long instead of a day, so it shows the game soon after the competition's
 * data is kept again. Only those pages, and only while that lasts. Nothing is fetched for them, except that a draw
 * found behind is read for the next hour, on that server, as its cup's own page reads it, so Next refreshes it if it
 * is stale, and a fixed-tie cup's draw or a continental competition's data that isn't kept is read and kept once
 * (#275, #285: the latter once an hour at most on a server; clubOtherGames). The refresh job keeps the continental
 * competitions' data and the cups' draws as well (refreshContinental, refreshCups), so a page rarely misses one.
 */
export const CLUB_RETRY_SECONDS = 3600;

/** How long a cup's draw (and every entry tagged with its `cup:{code}`) is kept (seconds). */
export function cupKeepSeconds(env: Record<string, string | undefined> = process.env, daily: boolean = DAILY_CUPS): number {
  return daily && env.REVALIDATE_TOKEN ? LONG_CUP_DRAW_SECONDS : CUP_DRAW_SECONDS;
}

/*
 * DECISION C, settled match pages (Jorge, 2026-11-15): a match page whose game
 * has its final score and kicked off more than SETTLED_MATCH_DAYS days ago is
 * built from a frozen record of that game (src/lib/settledMatch.ts): the
 * result, the pre-match odds, xG and likely scores, and both clubs' table rows
 * as they stood just after it. It no longer follows its league's results, so a
 * new result elsewhere in the league doesn't rebuild it; only a correction of
 * the game itself (its score, date or clubs, which the refresh job watches)
 * does, or its 30-day revalidate. The tradeoff: its two club cards stop
 * showing the clubs' current position, points and form (they say "after this
 * match" and link to the club pages, which keep the live numbers). Shorter
 * keeps more pages following the league (more rebuilds); longer freezes later.
 */
export const SETTLED_MATCH_DAYS = 7;

/*
 * CHOICE D, CDN-ONLY SETTLED MATCH PAGES (Jorge, issue #222, 2026-12-06): a settled game's page (decision C: its final
 * score in and kicked off more than SETTLED_MATCH_DAYS ago) is no longer stored as an ISR page, which is one billed ISR
 * write the first time anyone (mostly a crawler) opens it, in each of three languages. It is rendered on request and
 * kept by Vercel's CDN: `Cache-Control: public, max-age=0, s-maxage=SETTLED_CDN_SECONDS` plus a stale-while-revalidate window of
 * SETTLED_CDN_STALE_SECONDS, set by next.config.ts for the addresses old enough to be settled (src/lib/settledCdn.ts).
 * Its record (src/lib/settledMatch.ts) stays in the data cache, so a render reads one entry and works nothing out.
 *
 * What it costs: a page nobody opens again within SETTLED_CDN_SECONDS (+ the stale window) is rendered again on its next
 * visit (a function run reading one entry) instead of read from the ISR cache; and after a production deploy every
 * page is rendered once again (as an ISR page would be: a deploy empties both caches), but writes nothing.
 * Corrections: the refresh job's matchSettledTag expiry reaches the record, not the CDN's copy, so a corrected score is
 * shown within SETTLED_CDN_SECONDS (and one more view, with the stale window). To show it sooner, purge the CDN cache
 * for the page (Vercel: the project's Caches > CDN purge, or `vercel cache purge`); no setting needs changing.
 *
 * Off: no rewrite and no header, every match page is an ISR page as before decision D.
 */
export const CDN_ONLY_SETTLED_PAGES = true;

/** How long the CDN serves a settled page without asking again (seconds): a correction shows within this. */
export const SETTLED_CDN_SECONDS = 172_800;

/** …and how long past that it may serve the old copy while it renders the new one (seconds). */
export const SETTLED_CDN_STALE_SECONDS = 604_800;

/*
 * CHOICE F, CDN-ONLY NOINDEX PAGES (Jorge, issue #290, 2026-12-12): a club's chance pages
 * (/{league}/team/{club}/chances/{outcome}) and the round reports (/{league}/odds/matchday-{n}) are no longer stored as
 * ISR pages. Both are out of search (src/lib/indexPolicy.ts: CLUB_CHANCE_PAGES_INDEXED, ODDS_ARCHIVE_INDEXED_ROUNDS;
 * the latest round's own page is the /odds page's twin), yet each was a billed ISR write (HTML, RSC data and segments)
 * every time a crawler came back after its revalidate, in each of three languages: about 37% of the site's ISR write
 * bytes (production logs, Dec 11-12). They are rendered on request (`dynamic = "force-dynamic"` in both pages) and
 * kept by Vercel's CDN, whose reads and writes are free: next.config.ts sets their cache headers (src/lib/noindexCdn.ts),
 * as choice D does for settled match pages. What they read stays in the data cache (the league's data, the outlook, the
 * snapshots and the archive), so a render reads kept entries and asks ESPN nothing new.
 *
 * What it costs: a page nobody opens again within its CDN time (+ the stale window) is rendered again on its next visit
 * (a function run reading kept entries) instead of read from the ISR cache; a production deploy empties the CDN as it
 * did the ISR cache. Freshness: a chance page is at most CHANCES_CDN_SECONDS old (+ one visit in the stale window),
 * fresher than its old 24-hour net; a round report at most ROUND_CDN_SECONDS (a past round doesn't change; the latest
 * round's page follows the league's data within the hour). To show a change sooner, purge the CDN cache for the page
 * (Vercel: the project's Caches > CDN purge, or `vercel cache purge`); no setting needs changing.
 *
 * Off: set this to false, and give the two pages back `export const revalidate` (86400 for the chance page,
 * 2592000 for the round report) in place of `dynamic`: Next only reads a literal there, so it can't follow this
 * constant by itself (src/lib/noindexCdn.test.ts checks that the pages and this agree).
 */
export const CDN_ONLY_NOINDEX_PAGES = true;

/** How long the CDN serves a club's chance page without asking again (seconds). */
export const CHANCES_CDN_SECONDS = 1800;

/** …and how long past that it may serve the old copy while it renders the new one (seconds). */
export const CHANCES_CDN_STALE_SECONDS = 1800;

/** How long the CDN serves a round report without asking again (seconds). */
export const ROUND_CDN_SECONDS = 3600;

/** …and how long past that it may serve the old copy while it renders the new one (seconds). */
export const ROUND_CDN_STALE_SECONDS = 86_400;
