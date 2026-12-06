import type { Metadata } from "next";
import MatchPage, { generateMetadata as matchMetadata } from "../../match/[matchSlug]/page.tsx";

/*
 * A settled game's match page, rendered on request and kept by the CDN, not stored as an ISR page (choice D,
 * src/lib/costChoices.ts). Nobody links here: next.config.ts rewrites the old finished games' addresses
 * (/{locale}/{league}/match/{slug}) to this route (src/lib/settledCdn.ts) and gives them their cache header, so the
 * address, the canonical and every link stay the match page's. The page is the match page itself.
 */
export const dynamic = "force-dynamic";

export default MatchPage;

type Props = Parameters<typeof matchMetadata>[0];

/** The match page's metadata. Its card is a file next to the match page (opengraph-image), which this route has no copy of: named here. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const base = await matchMetadata({ params });
  if (!base.openGraph) return base;
  const { locale, league, matchSlug } = await params;
  const images = [{ url: `/${locale}/${league}/match/${matchSlug}/opengraph-image`, width: 1200, height: 630, type: "image/png", alt: "FootSimu match prediction" }];
  return { ...base, openGraph: { ...base.openGraph, images }, twitter: { ...base.twitter, images } };
}
