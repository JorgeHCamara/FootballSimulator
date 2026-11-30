import { timedCard } from "../../../../lib/cardPerf.ts";
import { oddsCardImage } from "../../../../lib/oddsCard.tsx";
import { OG_SIZE } from "../../../../lib/ogImage.tsx";

export const alt = "FootSimu odds report";
export const size = OG_SIZE;
export const contentType = "image/png";

/** The latest report's card, from its card snapshot (src/lib/oddsCard.tsx). Also the page's twitter:image. */
export default async function Image({ params }: { params: Promise<{ locale: string; league: string }> }) {
  const p = await params;
  return timedCard("odds", p.locale, p.league, (note) => oddsCardImage(p.locale, p.league, undefined, note));
}
