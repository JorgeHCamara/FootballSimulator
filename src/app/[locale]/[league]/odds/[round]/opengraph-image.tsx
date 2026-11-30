import { cardNotFound } from "../../../../../lib/cardCache.ts";
import { timedCard } from "../../../../../lib/cardPerf.ts";
import { oddsCardImage } from "../../../../../lib/oddsCard.tsx";
import { roundFromParam } from "../../../../../lib/oddsReports.ts";
import { OG_SIZE } from "../../../../../lib/ogImage.tsx";

export const alt = "FootSimu odds report";
export const size = OG_SIZE;
export const contentType = "image/png";

/** A round's report card: the race after it, the top five with their changes (src/lib/oddsCard.tsx). Also the page's twitter:image. */
export default async function Image({ params }: { params: Promise<{ locale: string; league: string; round: string }> }) {
  const p = await params;
  const round = roundFromParam(p.round);
  if (round === undefined) return cardNotFound();
  return timedCard("odds-round", p.locale, `${p.league}/${p.round}`, (note) => oddsCardImage(p.locale, p.league, round, note));
}
