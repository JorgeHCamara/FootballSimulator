import { getTranslations } from "next-intl/server";
import { routing } from "../../../i18n/routing.ts";
import { OG_SIZE } from "../../../lib/ogImage.tsx";
import { renderCareerCover } from "../../../lib/careerCover.tsx";
import { timedCard } from "../../../lib/cardPerf.ts";

export const alt = "FootSimu – Your Career. Your Legacy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export const dynamicParams = false;

export default async function Image({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return timedCard("career", locale, "career", async () => {
    const t = await getTranslations({ locale, namespace: "OgCards" });
    return renderCareerCover({ title: t("careerTitle"), slogan: t("careerSlogan") });
  });
}
