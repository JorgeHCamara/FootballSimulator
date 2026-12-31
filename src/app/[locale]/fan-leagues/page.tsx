import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { requireLocale } from "../../../lib/localeGuard.ts";
import { alternates, OG_LOCALE, SITE_NAME, twitterCard } from "../../../lib/site.ts";
import { fanCopy } from "./copy.ts";
import { FanLeaguePage } from "./FanLeaguePage.tsx";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  requireLocale(locale);
  const { title, description } = fanCopy[locale];
  const images = [{ url: `/${locale}/fan-leagues/opengraph-image?v=poster-1`, width: 1200, height: 630, alt: title, type: "image/jpeg" }];
  return {
    title, description, alternates: alternates(locale, "/fan-leagues"),
    openGraph: { title, description, images, url: `/${locale}/fan-leagues`, locale: OG_LOCALE[locale], type: "website", siteName: SITE_NAME },
    twitter: twitterCard({ title, description, images }),
  };
}

export default async function FanLeaguesPage({ params }: Props) {
  const { locale } = await params;
  requireLocale(locale);
  setRequestLocale(locale);
  return <FanLeaguePage locale={locale} />;
}
