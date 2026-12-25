/**
 * Production-only IndexNow ping: one batched POST of indexable, ISR-cached URLs after a refresh.
 * Never throws. GitHub Actions call this; the site itself does not.
 */

import { getCompetitionBySlug } from "../config/competitions.ts";
import { CUPS } from "../config/cups.ts";
import {
  INDEXNOW_BATCH,
  INDEXNOW_ENDPOINT,
  INDEXNOW_HOST,
  INDEXNOW_ORIGIN,
  INDEXNOW_TIMEOUT_MS,
  indexNowKey,
  indexNowKeyLocation,
} from "../config/indexNow.ts";
import { getLeagueByCode } from "../config/leagues.ts";

const LOCALES = ["en", "pt", "es"] as const;

export interface IndexNowPayload {
  host: string;
  key: string;
  keyLocation: string;
  urlList: string[];
}

export interface IndexNowPingResult {
  sent: boolean;
  skipped?: "not-production" | "no-urls";
  status?: number;
  urls: string[];
}

/** True only for the live site `https://footsimu.com` (no www, no preview, no local). */
export function isProductionIndexNowSite(site: string | undefined): boolean {
  if (!site?.trim()) return false;
  try {
    const url = new URL(site.trim());
    return url.protocol === "https:" && url.hostname === INDEXNOW_HOST && url.port === "" && (url.pathname === "/" || url.pathname === "");
  } catch {
    return false;
  }
}

/** Preview, uat and local must never ping, even if a site URL is mis-set. */
export function isProductionIndexNowEnv(env: NodeJS.Dict<string> = process.env): boolean {
  const vercelEnv = env.VERCEL_ENV?.trim();
  if (vercelEnv && vercelEnv !== "production") return false;
  if (env.VERCEL === "1" && vercelEnv !== "production") return false;
  return true;
}

/** Home and Career in each language: the core pages IndexNow is told about after a refresh. */
export function indexNowCoreUrls(): string[] {
  return LOCALES.flatMap((locale) => [`${INDEXNOW_ORIGIN}/${locale}`, `${INDEXNOW_ORIGIN}/${locale}/career`]);
}

const competitionSlug = (code: string): string | undefined =>
  getLeagueByCode(code)?.slug ?? CUPS.find((cup) => cup.code === code)?.slug;

/** Canonical league (and cup) pages for the competitions that changed, in each language. */
export function indexNowLeagueUrls(codes: readonly string[]): string[] {
  const slugs = [...new Set(codes.map((code) => competitionSlug(code.trim().toUpperCase())).filter((slug): slug is string => Boolean(slug)))];
  return LOCALES.flatMap((locale) => slugs.map((slug) => `${INDEXNOW_ORIGIN}/${locale}/${slug}`));
}

/**
 * An address IndexNow may be told about: production origin, a locale prefix, no query or hash, and either a core
 * page or a competition's own page. Club, match, chance, odds-report and other paths are left out.
 */
export function isIndexNowUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.origin !== INDEXNOW_ORIGIN || url.search || url.hash) return false;
    const path = url.pathname.replace(/\/$/, "") || "/";
    if (LOCALES.some((locale) => path === `/${locale}` || path === `/${locale}/career`)) return true;
    const match = /^\/(en|pt|es)\/([a-z0-9-]+)$/.exec(path);
    return Boolean(match && getCompetitionBySlug(match[2]!));
  } catch {
    return false;
  }
}

/** Keep only allowed canonical URLs, each once, in the order given. */
export function filterIndexNowUrls(urls: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const url of urls) {
    if (!isIndexNowUrl(url) || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

/** Core pages plus the updated competitions' pages. */
export function indexNowUrlsForRefresh(codes: readonly string[]): string[] {
  return filterIndexNowUrls([...indexNowCoreUrls(), ...indexNowLeagueUrls(codes)]);
}

/** Competition codes from a refresh or publication payload. */
export function indexNowCodesFromRefresh(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const body = payload as {
    refreshed?: unknown;
    continental?: { refreshed?: unknown };
    cups?: { refreshed?: unknown };
    published?: unknown;
  };
  const codes: string[] = [];
  const take = (value: unknown) => {
    if (!Array.isArray(value)) return;
    for (const item of value) if (typeof item === "string" && item.trim()) codes.push(item.trim().toUpperCase());
  };
  take(body.refreshed);
  take(body.continental?.refreshed);
  take(body.cups?.refreshed);
  if (typeof body.published === "string") {
    for (const part of body.published.split(",")) {
      const code = part.split(":")[1];
      if (code) codes.push(code.trim().toUpperCase());
    }
  }
  return [...new Set(codes)];
}

/** The JSON body of one IndexNow POST. */
export function indexNowPayload(urlList: readonly string[], key: string = indexNowKey()): IndexNowPayload {
  return {
    host: INDEXNOW_HOST,
    key,
    keyLocation: indexNowKeyLocation(key),
    urlList: [...urlList],
  };
}

export interface PingIndexNowOptions {
  site?: string;
  leagueCodes?: readonly string[];
  urls?: readonly string[];
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  env?: NodeJS.Dict<string>;
  key?: string;
}

/**
 * Send one batched IndexNow POST for production footsimu.com. Logs a warning and returns on any skip or failure;
 * never throws, so a refresh job can always continue.
 */
export async function pingIndexNow(options: PingIndexNowOptions = {}): Promise<IndexNowPingResult> {
  const env = options.env ?? process.env;
  const site = (options.site ?? env.INDEXNOW_SITE ?? env.SITE_URL ?? env.SITE ?? "").replace(/\/$/, "");
  try {
    if (!isProductionIndexNowEnv(env) || !isProductionIndexNowSite(site)) {
      console.warn(`IndexNow skipped: not production https://${INDEXNOW_HOST} (site ${site}${env.VERCEL_ENV ? `, VERCEL_ENV=${env.VERCEL_ENV}` : ""})`);
      return { sent: false, skipped: "not-production", urls: [] };
    }
    const urls = filterIndexNowUrls(options.urls ?? indexNowUrlsForRefresh(options.leagueCodes ?? [])).slice(0, INDEXNOW_BATCH);
    if (!urls.length) {
      console.warn("IndexNow skipped: no indexable URLs to send");
      return { sent: false, skipped: "no-urls", urls: [] };
    }
    const payload = indexNowPayload(urls, options.key ?? indexNowKey(env.INDEXNOW_KEY));
    const res = await (options.fetchImpl ?? fetch)(INDEXNOW_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(options.timeoutMs ?? INDEXNOW_TIMEOUT_MS),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 200);
      console.warn(`IndexNow HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
      return { sent: false, status: res.status, urls };
    }
    console.log(`IndexNow: ${urls.length} addresses, HTTP ${res.status}`);
    return { sent: true, status: res.status, urls };
  } catch (error) {
    console.warn(`IndexNow failed: ${error instanceof Error ? error.message : String(error)}`);
    return { sent: false, urls: [] };
  }
}
