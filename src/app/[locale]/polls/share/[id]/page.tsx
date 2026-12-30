import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClientMessages } from "../../../../../components/ClientMessages.tsx";
import { FanPolls } from "../../../../../components/FanPolls.tsx";
import { POLLS } from "../../../../../config/polls.ts";
import { POLL_SCOPE } from "../../../../../i18n/clientMessages.ts";
import { requireLocale } from "../../../../../lib/localeGuard.ts";
import { OG_LOCALE, SITE_NAME, twitterCard } from "../../../../../lib/site.ts";
import "../../polls.css";

type Props = { params: Promise<{ locale: string; id: string }> };
export const dynamicParams = false;
export function generateStaticParams() {
  return POLLS.map(({ id }) => ({ id }));
}

async function ballot(params: Props["params"]) {
  const { locale, id } = await params;
  requireLocale(locale);
  const poll = POLLS.find(p => p.id === id);
  if (!poll) notFound();
  return { locale, poll };
}

// Give social scrapers a distinct URL while keeping the hub as the search entry.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, poll } = await ballot(params);
  const t = await getTranslations({ locale, namespace: "Polls" });
  const title = poll.kind === "binary" ? t("united.question") : t("question", { league: poll.league, season: poll.season, code: poll.code });
  const description = poll.kind === "binary" ? `${poll.league} ${poll.season} · ${t("cardVote")}` : t("intro");
  return {
    title, description, robots: { index: false, follow: true },
    alternates: { canonical: `/${locale}/polls` },
    openGraph: { title, description, type: "website", siteName: SITE_NAME,
      locale: OG_LOCALE[locale], url: `/${locale}/polls/share/${poll.id}` },
    twitter: twitterCard({ title, description }),
  };
}

export default async function SharedPoll({ params }: Props) {
  const { locale, poll } = await ballot(params);
  setRequestLocale(locale);
  return <ClientMessages scope={POLL_SCOPE}><FanPolls polls={[poll]} /></ClientMessages>;
}
