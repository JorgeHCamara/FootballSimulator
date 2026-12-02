import { timedCard } from "../../../../../lib/cardPerf.ts";
import { OG_SIZE } from "../../../../../lib/ogImage.tsx";
import { worldResultCard } from "../../../../../lib/worldResultCard.tsx";

export const alt = "FootSimu – My World";
export const size = OG_SIZE;
export const contentType = "image/png";

/** A My World season's result card, from the link alone (src/lib/worldResultCard.tsx). Also the page's twitter:image. */
export default async function Image({ params }: { params: Promise<{ locale: string; code: string }> }) {
  const p = await params;
  return timedCard("world-card", p.locale, p.code, () => worldResultCard(p.locale, p.code));
}
