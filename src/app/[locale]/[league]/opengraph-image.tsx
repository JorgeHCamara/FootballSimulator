import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { COMPETITIONS, isCupLike } from "../../../config/competitions.ts";
import { routing } from "../../../i18n/routing.ts";
import { OG_SIZE } from "../../../lib/ogImage.tsx";
import { renderCompetitionCard } from "../../../lib/competitionCard.tsx";
import { timedCard } from "../../../lib/cardPerf.ts";

export const alt = "FootSimu · Football simulator";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Drawn at build time, as the league pages are (every language, every league and cup): served as files, never by a function. */
export function generateStaticParams() {
  return routing.locales.flatMap((locale) => COMPETITIONS.map((c) => ({ locale, league: c.slug })));
}

/** Only these: any other address is a 404, not a card drawn for it on request. */
export const dynamicParams = false;

async function drawImage({ params }: { params: Promise<{ locale: string; league: string }> }) {
  const { locale, league: slug } = await params;
  const competition = COMPETITIONS.find(c => c.slug === slug);
  if (!competition) notFound();
  const meta = await getTranslations({ locale, namespace: "Metadata" });
  const country = await getTranslations({ locale, namespace: "Countries" });
  return renderCompetitionCard(competition, {
    country: country(competition.country),
    prompt: meta(isCupLike(competition) ? "cupCardPrompt" : "leagueCardPrompt"),
    action: meta("homeCardAction"),
  });
}

/** The card, with its [perf] line (src/lib/cardPerf.ts). */
export default async function Image(props: { params: Promise<{ locale: string; league: string }> }) {
  const p = await props.params;
  return timedCard("league", p.locale, p.league, () => drawImage(props));
}
