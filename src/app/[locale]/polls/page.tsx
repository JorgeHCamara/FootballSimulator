import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClientMessages } from "../../../components/ClientMessages.tsx";
import { FanPolls } from "../../../components/FanPolls.tsx";
import { POLLS } from "../../../config/polls.ts";
import { POLL_SCOPE } from "../../../i18n/clientMessages.ts";
import { requireLocale } from "../../../lib/localeGuard.ts";
import { alternates, OG_LOCALE, twitterCard } from "../../../lib/site.ts";
import "./polls.css";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  requireLocale(locale);
  const t = await getTranslations({ locale, namespace: "Polls" });
  const title = t("title");
  const description = t("description");
  return {
    title, description, alternates: alternates(locale, "/polls"),
    openGraph: { title, description, url: `/${locale}/polls`, locale: OG_LOCALE[locale] },
    twitter: twitterCard({ title, description }),
  };
}

export default async function PollsPage({ params }: Props) {
  const { locale } = await params;
  requireLocale(locale);
  setRequestLocale(locale);
  return (
    <ClientMessages scope={POLL_SCOPE}>
      <FanPolls polls={POLLS} />
    </ClientMessages>
  );
}
