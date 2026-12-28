import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { fanClub } from "../../../../../config/fanLeagues.ts";
import { requireLocale } from "../../../../../lib/localeGuard.ts";
import { OG_LOCALE, SITE_NAME, twitterCard } from "../../../../../lib/site.ts";
import { FanLeaguePage } from "../../FanLeaguePage.tsx";
import { fanCopy } from "../../copy.ts";
import { cardPath, invitePath, invites } from "../../invite.ts";

type Props = { params: Promise<{ locale: string; clubId: string }> };

async function invitation(params: Props["params"]) {
  const { locale, clubId } = await params;
  requireLocale(locale);
  const team = fanClub(clubId);
  if (!team) notFound();
  return { locale, ...team };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, club, country } = await invitation(params);
  const t = fanCopy[locale];
  const title = invites[locale].alt.replace("{club}", club.shortName) + " · " + t.countries[country];
  const description = t.invitation.replace("{club}", club.shortName);
  const images = [{ url: cardPath(locale, club.id), width: 1200, height: 630, type: "image/jpeg", alt: title }];
  // Give each invitation a unique social preview, with one search result for the game.
  return {
    title, description, robots: { index: false, follow: true },
    alternates: { canonical: `/${locale}/fan-leagues` },
    openGraph: { title, description, images, type: "website", siteName: SITE_NAME,
      locale: OG_LOCALE[locale], url: invitePath(locale, club.id) },
    twitter: twitterCard({ title, description, images }),
  };
}

export default async function ClubInvite({ params }: Props) {
  const { locale, club } = await invitation(params);
  setRequestLocale(locale);
  return <FanLeaguePage locale={locale} initialClubId={club.id} />;
}
