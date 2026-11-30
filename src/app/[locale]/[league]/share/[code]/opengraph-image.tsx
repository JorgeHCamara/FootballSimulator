import { timedCard } from "../../../../../lib/cardPerf.ts";
import { OG_SIZE } from "../../../../../lib/ogImage.tsx";
import { shareScenarioCard } from "../../../../../lib/shareScenarioCard.ts";

export const alt = "FootSimu prediction";
export const size = OG_SIZE;
export const contentType = "image/png";

/** The share card: the predicted table from the link, nothing simulated (src/lib/shareScenarioCard.ts). Also the page's twitter:image. */
export default async function Image({ params }: { params: Promise<{ locale: string; league: string; code: string }> }) {
  const p = await params;
  return timedCard("share", p.locale, `${p.league}/${p.code}`, (note) => shareScenarioCard(p.locale, p.league, p.code, note));
}
