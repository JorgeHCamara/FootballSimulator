import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Icon } from "../../../../../components/Icon.tsx";
import { Link } from "../../../../../i18n/navigation.ts";
import { alternates, OG_LOCALE, SITE_NAME } from "../../../../../lib/site.ts";
import { resultPosition, resultSeason, worldCardPath } from "../../../../../lib/worldCard.ts";
import { resolveWorldResult } from "../../../../../lib/worldCardClub.ts";

type Params = Promise<{ locale: string; code: string }>;
const LANGS = ["en", "pt", "es"] as const;
const langOf = (locale: string) => LANGS.find((l) => l === locale);

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, code } = await params;
  const result = await resolveWorldResult(code);
  if (!result || !langOf(locale)) return {};
  const t = await getTranslations({ locale, namespace: "World" });
  const values = { club: result.club.name, season: resultSeason(result) };
  const title = t("card.metaTitle", values);
  const description = t("card.metaDescription", values);
  return {
    title,
    description,
    alternates: alternates(locale, `/my-world/card/${code}`),
    // One page per shared season: kept out of search results, links still followed.
    robots: { index: false, follow: true },
    // The card comes from the opengraph-image file next to this page (twitter:image too).
    openGraph: { type: "website", siteName: SITE_NAME, title, description, url: worldCardPath(locale, code), locale: OG_LOCALE[locale] },
    twitter: { card: "summary_large_image", title, description },
  };
}

/**
 * A shared My World season (issue #180): its card and headline, from the link alone (nothing is stored or read),
 * with a way to play one's own.
 */
export default async function WorldCardPage({ params }: { params: Params }) {
  const { locale, code } = await params;
  const lang = langOf(locale);
  const result = await resolveWorldResult(code);
  if (!lang || !result) notFound();
  setRequestLocale(lang);
  const t = await getTranslations("World");
  const season = resultSeason(result);
  const path = worldCardPath(lang, code);
  return (
    <div className="mx-auto max-w-3xl space-y-5" data-testid="world-card-page">
      <span className="inline-flex rounded-full bg-pitch-50 px-3 py-1 text-xs font-bold uppercase tracking-wide text-pitch-700 dark:bg-pitch-900/40 dark:text-pitch-100">{t("card.eyebrow")}</span>
      <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t("card.metaTitle", { club: result.club.name, season })}</h1>
      <p className="text-base font-semibold" data-testid="world-card-headline">
        {resultPosition(result, lang, t)}
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element -- the card itself, as shared (a PNG drawn once, kept by the CDN). */}
      <img src={`${path}/opengraph-image`} width={1200} height={630} alt={t("card.metaTitle", { club: result.club.name, season })} className="h-auto w-full rounded-xl border border-zinc-200 dark:border-zinc-800" />
      <Link href="/my-world" className="inline-flex h-11 items-center gap-2 rounded-lg bg-pitch-600 px-4 text-sm font-semibold text-white hover:bg-pitch-700" data-testid="world-card-cta">
        <Icon name="trophy" size={18} />
        {t("card.cta")}
      </Link>
    </div>
  );
}
