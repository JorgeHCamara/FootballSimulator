import { timedCard } from "../../../../../lib/cardPerf.ts";
import { clubCard } from "../../../../../lib/clubCard.ts";
import { OG_SIZE } from "../../../../../lib/ogImage.tsx";

export const alt = "FootSimu club chances";
export const size = OG_SIZE;
export const contentType = "image/png";

/**
 * A club page's card: its crest and name, where it stands and its chances, from its card snapshot (never a feed
 * or a season run: src/lib/clubCard.ts). Also the page's twitter:image (one address per card, one copy at the CDN).
 */
export default async function Image({ params }: { params: Promise<{ locale: string; league: string; teamSlug: string }> }) {
  const p = await params;
  return timedCard("team", p.locale, `${p.league}/${p.teamSlug}`, (note) => clubCard(p.locale, p.league, p.teamSlug, note));
}
