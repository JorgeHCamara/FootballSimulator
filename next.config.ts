import { clubRedirects } from "./src/lib/clubRedirects.ts";
import { existsSync, readdirSync } from "node:fs";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { tracingExcludes, tracingIncludes } from "./src/config/fileTracing.ts";
import { noindexCdnRules } from "./src/lib/noindexCdn.ts";
import { settledCdnRules } from "./src/lib/settledCdn.ts";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/**
 * A league's chance pages (/{league}/chances/{outcome}) were folded into the league page's Chances view
 * (issue #171): their old addresses go there for good (308), in the same language, at the edge (no function).
 * The outcome's race has its own anchor there (src/lib/chancePages.ts: leagueChancePath).
 */
const LEGACY_CHANCE_REDIRECT = {
  source: "/:locale(en|pt|es)/:league/chances/:outcome(title|promotion|playoffs|relegation)",
  destination: "/:locale/:league#chances-:outcome",
  permanent: true,
};

// Choice D (src/lib/costChoices.ts, src/lib/settledCdn.ts): old finished games' match pages are rendered on request and
// kept by the CDN, not stored as ISR pages. Decided once, as the config loads.
const settled = settledCdnRules();

// Choice F (src/lib/costChoices.ts, src/lib/noindexCdn.ts): a club's chance pages and the round reports, both out of
// search, are rendered on request and kept by the CDN, not stored as ISR pages.
const noindex = noindexCdnRules();

// The header search's club index (src/lib/siteSearchIndex.ts), written to public/search/ by
// scripts/build-search-index.ts before the build: its address for the browser, which fetches it when the search
// first opens. Named by its contents, so the CDN and browsers keep it for a year.
const searchDir = "public/search";
const searchIndex = existsSync(searchDir) ? readdirSync(searchDir).find((f) => /^clubs\.[0-9a-f]+\.txt$/.test(f)) : undefined;

// FootSimu Career's data file (src/lib/career/buildData.ts), written to public/career/ by scripts/build-career-data.ts
// before the build: fetched by the browser when a game starts, kept for a year (named by its contents).
const careerDir = "public/career";
const careerData = existsSync(careerDir) ? readdirSync(careerDir).find((f) => /^career\.[0-9a-f]+\.txt$/.test(f)) : undefined;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  env: { NEXT_PUBLIC_SEARCH_INDEX: searchIndex ? `/search/${searchIndex}` : "", NEXT_PUBLIC_CAREER_DATA: careerData ? `/career/${careerData}` : "" },
  // Leaves room for the football-data.org rate-limit wait (up to ~65s, twice)
  // when many league pages are generated at once during a build.
  staticPageGenerationTimeout: 180,
  // Files the server functions read from disk at run time, each route only its own (src/config/fileTracing.ts):
  // Past Winners' history, the odds snapshots, the stored xG, the card images' fonts and the site's own crests.
  outputFileTracingIncludes: tracingIncludes(),
  // …and the card images' files out of the pages that only import a card's module (its size, for their metadata).
  outputFileTracingExcludes: tracingExcludes(),
  // One address per card: the pages' twitter:image is their opengraph-image (the twitter-image files are gone), so a
  // card is drawn and kept once, not twice. Old links to a twitter-image are sent to it at the edge (no function).
  async redirects() {
    return [
      ...["team/:teamSlug", "match/:matchSlug", "share/:code", "odds", "odds/:round"].map((page) => ({
        source: `/:locale/:league/${page}/twitter-image`,
        destination: `/:locale/:league/${page}/opengraph-image`,
        permanent: true,
      })),
      // Keep old state detail links off the dynamic league handlers.
      ...["team/:teamSlug", "match/:matchSlug", "odds", "odds/:round"].map((page) => ({
        source: `/:locale(en|es|pt)/:league(paulista|carioca|gaucho|mineiro|catarinense|alagoano|paranaense|baiano|cearense|goiano|pernambucano)/${page}`,
        destination: "/:locale/:league",
        permanent: false,
      })),
      ...clubRedirects(),
      LEGACY_CHANCE_REDIRECT,
    ];
  },
  async rewrites() {
    return { beforeFiles: settled.rewrites, afterFiles: [], fallback: [] };
  },
  async headers() {
    return [
      ...settled.headers,
      ...noindex.headers,
      // Stable photo URLs can change in place. Only versioned derivatives are immutable.
      ...["/:file.:ext(webp|avif|jpg|jpeg|png)", "/battles/:path*.:ext(webp|avif)"].map(source => ({
        source, headers: [{ key: "Cache-Control", value: "public, max-age=3600" }],
      })),
      { source: "/photos/:path*.v:version([0-9]+).:ext(webp|avif)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/badges/:version/:size/:file", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/search/:file", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/career/:file", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/squads/:version/:file", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
  experimental: {
    // UAT's prebuilt preview reads published seasons over the network. Keep
    // those requests in one worker and retry transient failures per page.
    ...(process.env.GITHUB_REF === "refs/heads/uat" && process.env.VERCEL_ENV === "preview"
      ? { staticGenerationMinPagesPerWorker: 1000, staticGenerationMaxConcurrency: 3, staticGenerationRetryCount: 3 }
      : { staticGenerationMinPagesPerWorker: 100 }),
  },
};

export default withNextIntl(nextConfig);
