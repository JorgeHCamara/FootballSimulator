import { getTranslations } from "next-intl/server";
import { routing } from "../../../i18n/routing.ts";
import { timedCard } from "../../../lib/cardPerf.ts";
import { OG_SIZE, renderOgImage } from "../../../lib/ogImage.tsx";

export const alt = "FootSimu · Premier League · Bundesliga · LaLiga · 2026/27";
export const size = OG_SIZE;
export const contentType = "image/png";
export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.map(locale => ({ locale }));
}

export default async function Image({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Polls" });
  return timedCard("polls", locale, "polls", async () =>
    renderOgImage({ title: t("cardTitle"), subtitle: "Premier League · Bundesliga · LaLiga · 2026/27" }));
}
