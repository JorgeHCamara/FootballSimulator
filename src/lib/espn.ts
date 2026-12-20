import type { EspnEvent, EspnScoreboard } from "./espnFacts.ts";
export * from "./espnFacts.ts";
import { espnClubId, espnFixtureId } from "./providerIds.ts";
import { refuseWork } from "./cacheOnly.ts";
import { perfLog, since } from "./perfLog.ts";

// Offline review and import scripts only. The app reads stored publications.
const BASE_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer";

/** How long one ESPN request may take before it's given up (ms), where a caller asks for a limit (EspnInit.timeoutMs). */
export const ESPN_TIMEOUT_MS = 8000;

/**
 * A request's options, plus two of ours (both off unless given):
 * - timeoutMs: each request is aborted after that long (its own AbortSignal.timeout), so a slow ESPN can't
 *   hold the function open. The caller sees an error, as for any failed request.
 * - perf: one `[perf]` line per request (op "espn-fetch": the address past the API's base, its time with the
 *   body read, its status or "timeout").
 */
export type EspnInit = RequestInit & { timeoutMs?: number; perf?: boolean };

/** fetch, with EspnInit's two options (see there). */
export async function espnFetch(url: string, { timeoutMs, perf, ...init }: EspnInit = {}): Promise<Response> {
  // A card's cache-only read never goes to ESPN (src/lib/cacheOnly.ts).
  refuseWork("ESPN");
  const request = timeoutMs ? { ...init, signal: AbortSignal.timeout(timeoutMs) } : init;
  if (!perf) return fetch(url, request);
  const key = url.replace(/^https:\/\/site\.api\.espn\.com\/apis\/(site\/)?v2\/sports\/soccer\//, "");
  const start = performance.now();
  try {
    const res = await fetch(url, request);
    // The body read here (and handed on as it was), so the time is the whole download, within the same timeout.
    const body = await res.arrayBuffer();
    perfLog({ op: "espn-fetch", key, ms: since(start), cache: "miss", status: res.status, kb: Math.round(body.byteLength / 1024) });
    return new Response([204, 205, 304].includes(res.status) ? null : body, { status: res.status, statusText: res.statusText, headers: res.headers });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    perfLog({ op: "espn-fetch", key, ms: since(start), cache: "miss", ...(timedOut ? { timeout: true } : { error: true }) });
    throw error;
  }
}

export class EspnError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Every event in one calendar year (ESPN's "dates" filter accepts a plain year, not a range). */
export async function fetchEspnYear(slug: string, year: number, init: EspnInit = {}): Promise<EspnScoreboard> {
  const res = await espnFetch(`${BASE_URL}/${slug}/scoreboard?dates=${year}&limit=1000`, init);
  if (!res.ok) throw new EspnError(res.status, `ESPN ${slug} ${year}: HTTP ${res.status}`);
  return (await res.json()) as EspnScoreboard;
}

/** Each game's ground, by fixture id (ESPN ids), when the feed names it. */
export function espnVenues(events: readonly EspnEvent[]): Record<number, string> {
  const venues: Record<number, string> = {};
  for (const e of events) {
    const name = e.competitions[0]?.venue?.fullName?.trim();
    if (name) venues[espnFixtureId(e.id)] = name;
  }
  return venues;
}

const yyyymmdd = (time: number) => new Date(time).toISOString().slice(0, 10).replaceAll("-", "");

/** The calendar months (UTC) a span of time touches, as ESPN's "dates" filter takes them: "202611". */
export function monthsBetween(from: number, to: number): string[] {
  const out: string[] = [];
  const start = new Date(from);
  for (let year = start.getUTCFullYear(), month = start.getUTCMonth(); Date.UTC(year, month, 1) <= to; month === 11 ? (year++, (month = 0)) : month++) {
    out.push(`${year}${String(month + 1).padStart(2, "0")}`);
  }
  return out;
}

/**
 * A league's events around a span of time, from its scoreboard: a small
 * download (tens to a few hundred KB) next to the season's (4–6 MB, see
 * fetchEspnSeason). Asked for by day range (a day either side: ESPN's days
 * are US time); when ESPN refuses the range (HTTP 400, as it does at times),
 * by the calendar months the span touches instead. Events of every stage and
 * season in those days come back: the caller picks its own.
 */
export async function fetchEspnDays(slug: string, from: number, to: number, init: EspnInit = {}): Promise<EspnEvent[]> {
  const day = 86_400_000;
  const range = `${yyyymmdd(from - day)}-${yyyymmdd(to + day)}`;
  const res = await espnFetch(`${BASE_URL}/${slug}/scoreboard?dates=${range}&limit=300`, init);
  if (res.ok) return ((await res.json()) as EspnScoreboard).events ?? [];
  if (res.status !== 400) throw new EspnError(res.status, `ESPN ${slug} ${range}: HTTP ${res.status}`);
  const byId = new Map<string, EspnEvent>();
  for (const month of monthsBetween(from - day, to + day)) {
    const board = await espnFetch(`${BASE_URL}/${slug}/scoreboard?dates=${month}&limit=300`, init);
    if (!board.ok) throw new EspnError(board.status, `ESPN ${slug} ${month}: HTTP ${board.status}`);
    for (const event of ((await board.json()) as EspnScoreboard).events ?? []) byId.set(event.id, event);
  }
  return [...byId.values()];
}

interface EspnStandings {
  children?: { name: string; standings?: { entries?: { team: { id: string }; stats?: { name: string; value?: number }[] }[] } }[];
}

/** Points deductions in ESPN's standings (the `deductions` stat), by club; none when empty. */
export function espnDeductions(data: EspnStandings): Record<number, number> {
  const deductions: Record<number, number> = {};
  for (const group of data.children ?? []) {
    for (const entry of group.standings?.entries ?? []) {
      const value = entry.stats?.find((s) => s.name === "deductions")?.value;
      if (value && value > 0) deductions[espnClubId(entry.team.id)] = value;
    }
  }
  return deductions;
}

/** Points deductions in the league's current ESPN standings. */
export async function fetchEspnDeductions(slug: string, year: number, init: EspnInit = {}): Promise<Record<number, number>> {
  const res = await espnFetch(`https://site.api.espn.com/apis/v2/sports/soccer/${slug}/standings?season=${year}`, init);
  if (!res.ok) throw new EspnError(res.status, `ESPN ${slug} standings ${year}: HTTP ${res.status}`);
  return espnDeductions((await res.json()) as EspnStandings);
}

/** Separate tables of a league (MLS conferences) from ESPN's standings feed. */
export async function fetchEspnGroups(
  slug: string,
  year: number,
  init: EspnInit = {},
): Promise<{ name: string; teamIds: number[] }[]> {
  const res = await espnFetch(`https://site.api.espn.com/apis/v2/sports/soccer/${slug}/standings?season=${year}`, init);
  if (!res.ok) throw new EspnError(res.status, `ESPN ${slug} standings ${year}: HTTP ${res.status}`);
  const data = (await res.json()) as EspnStandings;
  return (data.children ?? []).map((group) => ({
    name: group.name,
    teamIds: (group.standings?.entries ?? []).map((e) => espnClubId(e.team.id)),
  }));
}

/**
 * Every event of the season starting in `year`. A split season (2026/27) spans
 * two calendar years, each of which also holds games of a neighbouring season,
 * so both years are fetched and filtered by the season ESPN tags each game with.
 */
export async function fetchEspnSeason(
  slug: string,
  year: number,
  seasons: "split" | "calendar",
  init: EspnInit = {},
): Promise<EspnEvent[]> {
  const years = seasons === "split" ? [year, year + 1] : [year];
  const boards = await Promise.all(years.map((y) => fetchEspnYear(slug, y, init)));
  const byId = new Map<string, EspnEvent>();
  for (const event of boards.flatMap((b) => b.events ?? [])) {
    if (event.season && event.season.year !== year) continue;
    byId.set(event.id, event);
  }
  return [...byId.values()];
}
