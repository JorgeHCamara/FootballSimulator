import { getTranslations } from "next-intl/server";
import { requireLocale } from "../../../../lib/localeGuard.ts";
import { timedCard } from "../../../../lib/cardPerf.ts";
import { renderFanCover } from "../../../../lib/fanCover.tsx";

export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  requireLocale(locale);
  return timedCard("fan-leagues", locale, "hub", async () => {
    const t = await getTranslations({ locale, namespace: "OgCards" });
    return renderFanCover({ title: t("fanTitle"), slogan: t("fanSlogan") });
  });
}
