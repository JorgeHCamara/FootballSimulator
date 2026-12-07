import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { tracingExcludes, tracingIncludes } from "./src/config/fileTracing.ts";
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

const nextConfig: NextConfig = {
  reactStrictMode: true,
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
      LEGACY_CHANCE_REDIRECT,
    ];
  },
  async rewrites() {
    return { beforeFiles: settled.rewrites, afterFiles: [], fallback: [] };
  },
  async headers() {
    return settled.headers;
  },
  experimental: {
    // Generate all pages in one worker so each league is fetched once per build
    // (see getLeagueData), keeping deploys under the API's 10 requests/minute.
    staticGenerationMinPagesPerWorker: 100,
  },
};

export default withNextIntl(nextConfig);
