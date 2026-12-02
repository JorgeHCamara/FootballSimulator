import { realWorldWinners } from "../../../../lib/worldStatic.ts";

/**
 * My World's real Past Winners (issue #179): made once at build time from the committed history files, served as a
 * static file from the CDN. The page links it with a hash of its content (worldWinnersUrl), so it can be kept for good.
 */
export const dynamic = "force-static";

export function GET() {
  return Response.json(realWorldWinners(), { headers: { "cache-control": "public, max-age=31536000, immutable" } });
}
