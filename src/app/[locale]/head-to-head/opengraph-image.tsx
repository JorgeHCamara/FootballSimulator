import { getTranslations } from "next-intl/server";
import { routing } from "../../../i18n/routing.ts";
import { renderBattleCover } from "../../../lib/battleCover.tsx";
import { timedCard } from "../../../lib/cardPerf.ts";
import { OG_SIZE } from "../../../lib/ogImage.tsx";

export const alt = "FootSimu · Head-to-Head · Players & Clubs";
export const size = OG_SIZE;
export const contentType = "image/jpeg";
export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.map(locale => ({ locale }));
}

export default async function Image({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Battles" });
  return timedCard("head-to-head", locale, "head-to-head", () => renderBattleCover({
    title: t("tab"), players: t("players"), clubs: t("clubs"), challenge: t("challenge"),
  }));
}
