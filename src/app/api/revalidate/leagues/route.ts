import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { authorized } from "../../../../lib/leagueRefresh.ts";
import { perfLog, since } from "../../../../lib/perfLog.ts";
import { announceSeason, announcePublications, expireArchives, refreshLeagues, runtimeKeepers } from "../../../../lib/refreshRun.ts";

/** Every domestic league's ESPN data, a few leagues at a time. */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** Expired at once, not served stale (see refreshLeagues in src/lib/refreshRun.ts). */
const expire = (tag: string) => revalidateTag(tag, { expire: 0 });

/**
 * Refreshes a league's pages together when its results change (see
 * src/lib/leagueRefresh.ts): for every domestic league (`?league=PL` for one),
 * compares ESPN's data now with the cached copy and, only when it changed,
 * revalidates the league's data and outlook tags, so its league page, club
 * pages and match pages are all rebuilt from the new data on their next
 * visit. Never a card tag (cardTag): the share cards follow from their own
 * snapshots, within a day (src/lib/cardSnapshot.ts). Called every 30 minutes by .github/workflows/revalidate-leagues.yml;
 * only with the REVALIDATE_TOKEN the site is configured with (404 when it has
 * none).
 *
 * Only the leagues that need it are checked against ESPN on a run (refreshPlan:
 * a game near, under way or just over, the league's periodic turn, or a cached
 * copy missing or not ESPN's); the others are "skipped". A league with a game
 * near is checked with the small scoreboard feed first ("via": "scoreboard")
 * and its season downloaded only when that differs ("via": "season"; see
 * scoreboardVerdict). `?full=1` checks every league's season, `?league=PL`
 * that one's, whatever the plan.
 *
 * The cups are checked in the same run (refreshCups): a cup with a game near, under way or just over is compared
 * with ESPN through its scoreboard first and, when its draw or a result changed, its `cup:{code}` tag is expired, so
 * its pages are rebuilt on their next visit (the cups' draws are kept a day, see cupKeepSeconds). The answer's `cups`
 * lists them: what was checked, downloaded, cleared by the small feed and refreshed. `?league=FAC` checks that cup
 * whatever the plan, `?full=1` every cup.
 *
 * The continental competitions are read in the same run (refreshContinental, #285), and so are the cups' draws: each
 * as its own page reads it, so one that isn't in the data cache is downloaded and kept once ("filled": the club pages
 * and the berths read them cache-only, and would otherwise miss them until their own pages were rebuilt), and a
 * continental competition with a game near, under way or just over is compared with ESPN as a domestic league is,
 * its data and outlook tags expired when a result or a fixture changed. `?league=UCL` checks that one whatever the
 * plan.
 *
 * `?archive=PL` (a list, or `all`) instead expires those leagues' past-round
 * odds reports (src/lib/oddsArchive.ts): their entries are worked out again,
 * and their pages rebuilt, on their next visit. For a correction their
 * snapshots don't carry.
 *
 * `?publish=snapshots:PL:<sha256>,xg:PL:<sha256>` instead announces files the
 * daily job has just committed to main (src/lib/publishedData.ts; the site
 * isn't deployed for them). Each file is first checked at the source by its
 * fingerprint ("pending" while GitHub still serves the last version: the job
 * asks again), then:
 * - new snapshots: the league's snapshots entry and the pages that read it
 *   (its latest report, its past rounds, the reports' hub, the sitemap) and
 *   its archive tag. Not its league, club or match pages;
 * - new xG: the league's xG entry and, with it, every page built from the
 *   league's data where its ratings use xG (they're tagged with it, see
 *   readXg), so their chances are worked out again from the new xG: the run
 *   is keyed by the xG it used (dataVersion), never expired by hand.
 * No other league is touched, and no ESPN data is read.
 */
export async function GET(request: NextRequest) {
  const token = process.env.REVALIDATE_TOKEN;
  if (!token) return Response.json({ error: "not configured" }, { status: 404 });
  if (!authorized(request.headers.get("authorization"), token)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const params = request.nextUrl.searchParams;
  const noStore = { headers: { "Cache-Control": "no-store" } };

  const archive = params.get("archive");
  if (archive) return Response.json({ archive: expireArchives(archive, expire) }, noStore);

  const publish = params.get("publish");
  if (publish?.startsWith("season:")) return Response.json(await announceSeason(publish, { expire }), noStore);
  if (publish) return Response.json(await announcePublications(publish, { expire }), noStore);

  const only = params.get("league")?.toUpperCase();
  const start = performance.now();
  const run = await refreshLeagues({ ...(only ? { only } : {}), full: params.get("full") === "1" }, { expire, ...runtimeKeepers });
  // One [perf] line for the run (each ESPN request has its own, op "espn-fetch"): how many leagues were checked,
  // downloaded and refreshed, and which ones were refreshed.
  const unavailable = run.results.filter((r) => r.reason === "unavailable").length;
  // Kept by this run because they weren't in the data cache (#285): continental competitions and cups' draws.
  const filled = [...run.continental.filled, ...run.cups.filled];
  perfLog({ op: "revalidate-leagues", key: only ?? "all", ms: since(start), cache: "miss", checked: run.checked, fetched: run.fetched, scoreboards: run.scoreboards, refreshed: run.refreshed.length, unavailable, leagues: run.refreshed.join(","), cupsChecked: run.cups.checked, cupsFetched: run.cups.fetched, cupsScoreboards: run.cups.scoreboards, cups: run.cups.refreshed.join(","), ...(run.berths.length ? { berths: run.berths.join(",") } : {}), continental: continentalField(run.continental), ...(filled.length ? { filled: filled.join(",") } : {}) });
  return Response.json(run, noStore);
}

/** The continental competitions' part of the run's [perf] line (#285), short: "checked/downloaded/scoreboards", then those refreshed. */
const continentalField = (c: { checked: number; fetched: number; scoreboards: number; refreshed: string[] }) =>
  `${c.checked}/${c.fetched}/${c.scoreboards}${c.refreshed.length ? `:${c.refreshed.join(",")}` : ""}`;
