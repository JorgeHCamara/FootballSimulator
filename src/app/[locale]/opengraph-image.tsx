import { getTranslations } from "next-intl/server";
import { COMPETITIONS } from "../../config/competitions.ts";
import { routing } from "../../i18n/routing.ts";
import { OG_SIZE } from "../../lib/ogImage.tsx";
import { renderHomeCard } from "../../lib/homeCard.tsx";
import { timedCard } from "../../lib/cardPerf.ts";

export const alt = "FootSimu – Football Simulator";
export const size = OG_SIZE;
export const contentType = "image/jpeg";

/** Drawn at build time, one per language: served as a file, never by a function. */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/** Only these: any other address is a 404, not a card drawn for it on request. */
export const dynamicParams = false;

async function drawImage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const home = await getTranslations({ locale, namespace: "Home" });
  const meta = await getTranslations({ locale, namespace: "Metadata" });
  return renderHomeCard({
    first: home("headlineA"),
    accent: home("headlineB"),
    competitions: meta("homeTagline", { count: COMPETITIONS.length }),
    action: meta("homeCardAction"),
  });
}

/** The card, with its [perf] line (src/lib/cardPerf.ts). */
export default async function Image(props: { params: Promise<{ locale: string }> }) {
  const p = await props.params;
  return timedCard("home", p.locale, `home`, () => drawImage(props));
}
