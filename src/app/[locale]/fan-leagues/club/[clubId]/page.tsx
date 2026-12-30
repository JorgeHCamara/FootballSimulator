import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { fanClub } from "../../../../../config/fanLeagues.ts";
import { requireLocale } from "../../../../../lib/localeGuard.ts";
import { OG_LOCALE, SITE_NAME, twitterCard } from "../../../../../lib/site.ts";
import { FanLeaguePage } from "../../FanLeaguePage.tsx";
import { fanCopy } from "../../copy.ts";
import { cardIntent, cardPath, invitePath, invites } from "../../invite.ts";
import { publicCard } from "../../publicCard.ts";

type Props = {
  params: Promise<{ locale: string; clubId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function invitation(params: Props["params"]) {
  const { locale, clubId } = await params;
  requireLocale(locale);
  const team = fanClub(clubId);
  if (!team) notFound();
  return { locale, ...team };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, club, country } = await invitation(params);
  const t = fanCopy[locale];
  const intent = cardIntent(await searchParams);
  const card = await publicCard(locale, club, intent).catch(() => undefined);
  const title = card && card.kind !== "invite" ? club.shortName + " · " + card.headline
    : invites[locale].alt.replace("{club}", club.shortName) + " · " + t.countries[country];
  const description = card?.message ?? t.invitation.replace("{club}", club.shortName);
  const image = cardPath(locale, club.id, false, card && intent);
  const url = !intent && card?.snapshotMinute !== undefined ? image + "&v=" + card.snapshotMinute : image;
  const images = [{ url, width: 1200, height: 630, type: "image/jpeg", alt: title }];
  // Give each invitation a unique social preview, with one search result for the game.
  return {
    title, description, robots: { index: false, follow: true },
    alternates: { canonical: `/${locale}/fan-leagues` },
    openGraph: { title, description, images, type: "website", siteName: SITE_NAME,
      locale: OG_LOCALE[locale], url: invitePath(locale, club.id, card && intent) },
    twitter: twitterCard({ title, description, images }),
  };
}

export default async function ClubInvite({ params, searchParams }: Props) {
  const { locale, club } = await invitation(params);
  setRequestLocale(locale);
  return <FanLeaguePage locale={locale} initialClubId={club.id} intent={cardIntent(await searchParams)} />;
}
