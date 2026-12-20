import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { authorized } from "../../../../lib/leagueRefresh.ts";
import { perfLog, since } from "../../../../lib/perfLog.ts";
import { announceSeason, announcePublications, expireArchives, refreshLeagues, runtimeKeepers } from "../../../../lib/refreshRun.ts";

/** Warm published competition data in bounded batches. */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** Expired at once, not served stale (see refreshLeagues in src/lib/refreshRun.ts). */
const expire = (tag: string) => revalidateTag(tag, { expire: 0 });

/**
 * An authenticated publication expires only validated, changed data.
 * Routine runs warm cup and continental entries and check qualification
 * holders. Even a forced run never polls a sports API.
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
  const unavailable = run.results.filter((r) => r.reason === "unavailable").length;
  // Kept by this run because they weren't in the data cache (#285): continental competitions and cups' draws.
  const filled = [...run.continental.filled, ...run.cups.filled];
  perfLog({ op: "revalidate-leagues", key: only ?? "all", ms: since(start), cache: "miss", checked: run.checked, fetched: run.fetched, scoreboards: run.scoreboards, refreshed: run.refreshed.length, unavailable, leagues: run.refreshed.join(","), cupsChecked: run.cups.checked, cupsFetched: run.cups.fetched, cupsScoreboards: run.cups.scoreboards, cups: run.cups.refreshed.join(","), ...(run.berths.length ? { berths: run.berths.join(",") } : {}), continental: continentalField(run.continental), ...(filled.length ? { filled: filled.join(",") } : {}) });
  return Response.json(run, noStore);
}

/** The continental competitions' part of the run's [perf] line (#285), short: "checked/downloaded/scoreboards", then those refreshed. */
const continentalField = (c: { checked: number; fetched: number; scoreboards: number; refreshed: string[] }) =>
  `${c.checked}/${c.fetched}/${c.scoreboards}${c.refreshed.length ? `:${c.refreshed.join(",")}` : ""}`;
