import { getTranslations } from "next-intl/server";
import { getCompetitionBySlug } from "../../../../config/competitions.ts";
import { CUPS } from "../../../../config/cups.ts";
import { routing } from "../../../../i18n/routing.ts";
import { timedCard } from "../../../../lib/cardPerf.ts";
import { OG_SIZE, renderOgImage } from "../../../../lib/ogImage.tsx";
import { pastWinnersArticle } from "../../../../lib/winners.ts";
import { hasPastWinners, historySlugs } from "../../../../lib/winnersData.ts";

export const alt = "FootSimu – Past Winners";
export const size = OG_SIZE;
export const contentType = "image/png";

/**
 * Past Winners' own card (issue #180: they showed the league's, without its cache-busting query): drawn at build
 * time for every Past Winners page, one per language, served as a file, never by a function.
 */
export function generateStaticParams() {
  const slugs = [...new Set([...historySlugs(), ...CUPS.filter((c) => !c.noPastWinnersPage).map((c) => c.slug)])];
  return routing.locales.flatMap((locale) => slugs.map((league) => ({ locale, league })));
}

/** Only these: any other address is a 404, not a card drawn for it on request. */
export const dynamicParams = false;

async function drawImage({ params }: { params: Promise<{ locale: string; league: string }> }) {
  const { locale, league: slug } = await params;
  const found = getCompetitionBySlug(slug)!;
  const competition = found.kind === "cup" ? found.cup : found.league;
  // A cup's history (the Copa do Brasil, issue #270) has no third place: its card says winner and runner-up.
  const [t, cards] = await Promise.all([getTranslations({ locale, namespace: "PastWinners" }), getTranslations({ locale, namespace: "OgCards" })]);
  return renderOgImage({ title: t("heading", { league: competition.name, article: pastWinnersArticle(competition.name, locale) }), subtitle: cards(found.kind === "cup" && hasPastWinners(slug) ? "pastWinnersTaglineCup" : "pastWinnersTagline"), flag: competition.flag });
}

/** The card, with its [perf] line (src/lib/cardPerf.ts). */
export default async function Image(props: { params: Promise<{ locale: string; league: string }> }) {
  const p = await props.params;
  return timedCard("past-winners", p.locale, `past-winners:${p.league}`, () => drawImage(props));
}
