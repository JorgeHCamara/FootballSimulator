import { getTranslations } from "next-intl/server";
import { routing } from "../../../i18n/routing.ts";
import { timedCard } from "../../../lib/cardPerf.ts";
import { OG_SIZE } from "../../../lib/ogImage.tsx";
import { renderPollCard } from "../../../lib/pollCard.tsx";

export const alt = "FootSimu · Premier League · Bundesliga · LaLiga · Brasileirão";
export const size = OG_SIZE;
export const contentType = "image/jpeg";
export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.map(locale => ({ locale }));
}

export default async function Image({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Polls" });
  return timedCard("polls", locale, "polls", () =>
    renderPollCard({ title: t("title"), first: t("hubFirst"), accent: t("hubAccent"), vote: t("cardVote") }));
}
