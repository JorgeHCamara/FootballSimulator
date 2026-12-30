import { getTranslations } from "next-intl/server";
import { routing } from "../../../i18n/routing.ts";
import { OG_SIZE } from "../../../lib/ogImage.tsx";
import { renderWorldCover } from "../../../lib/worldCover.tsx";
import { timedCard } from "../../../lib/cardPerf.ts";

export const alt = "FootSimu – Your World. Your Rules.";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Drawn at build time, one per language (issue #180): served as a file, never by a function; no live numbers in it. */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/** Only these: any other address is a 404, not a card drawn for it on request. */
export const dynamicParams = false;

async function drawImage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return renderWorldCover({ title: t("OgCards.myWorldTitle"), slogan: t("World.slogan") });
}

/** The card, with its [perf] line (src/lib/cardPerf.ts). */
export default async function Image(props: { params: Promise<{ locale: string }> }) {
  const p = await props.params;
  return timedCard("my-world", p.locale, "my-world", () => drawImage(props));
}
