import { timedCard } from "../../../../../lib/cardPerf.ts";
import { matchCard } from "../../../../../lib/matchCard.ts";
import { OG_SIZE } from "../../../../../lib/ogImage.tsx";

export const alt = "FootSimu match programme and prediction";
export const size = OG_SIZE;
export const contentType = "image/png";

/**
 * A match page's card: the two clubs, the match date, and the model's win/draw/loss chances (with the final score
 * once played), from its card snapshot (src/lib/matchCard.ts). Also the page's twitter:image.
 */
export default async function Image({ params }: { params: Promise<{ locale: string; league: string; matchSlug: string }> }) {
  const p = await params;
  return timedCard("match", p.locale, `${p.league}/${p.matchSlug}`, (note) => matchCard(p.locale, p.league, p.matchSlug, note));
}
