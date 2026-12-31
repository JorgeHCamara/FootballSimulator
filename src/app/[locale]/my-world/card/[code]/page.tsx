import "./result.css";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Icon } from "../../../../../components/Icon.tsx";
import { Link } from "../../../../../i18n/navigation.ts";
import { alternates, OG_LOCALE, SITE_NAME, twitterCard } from "../../../../../lib/site.ts";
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
    twitter: twitterCard({ title, description }),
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
    <div className="world-result" data-testid="world-card-page">
      <div className="world-result-copy">
        <span><Icon name="trophy" size={17} />{t("card.eyebrow")}</span>
        <h1>{t("card.metaTitle", { club: result.club.name, season })}</h1>
        <p data-testid="world-card-headline">{resultPosition(result, lang, t)}</p>
      </div>
      <a className="world-result-image" href={`${path}/opengraph-image`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the card itself, as shared (a PNG drawn once, kept by the CDN). */}
        <img src={`${path}/opengraph-image`} width={1200} height={630} alt={t("card.metaTitle", { club: result.club.name, season })} />
      </a>
      <Link className="world-result-play" href="/my-world" data-testid="world-card-cta">
        {t("card.cta")} <Icon name="arrow-right" size={18} />
      </Link>
    </div>
  );
}
