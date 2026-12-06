import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ClientMessages } from "../../../../components/ClientMessages.tsx";
import { OddsReportView } from "../../../../components/OddsReportView.tsx";
import { SHARE_MENU_SCOPE } from "../../../../i18n/clientMessages.ts";
import { reportMetadata } from "../../../../lib/oddsText.ts";
import { loadReport } from "../../../../lib/oddsPage.ts";
import { OG_LOCALE, SITE_NAME, alternates } from "../../../../lib/site.ts";
import { reportReads } from "../../../../lib/reportReads.ts";

/**
 * The latest round's report; it changes when a new round's snapshot is deployed (the snapshots' published tag), the
 * results in its sentences with the league's data (as the league page): both tags are expired by the refresh job, so
 * a day at most otherwise (#219, as the league page: the entries it reads are kept the safety net).
 */
export const revalidate = 86400;

type Params = Promise<{ locale: string; league: string }>;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, league } = await params;
  const loaded = await loadReport(league);
  if (!loaded) return {};
  const { title, description, path, indexable } = await reportMetadata(loaded, locale, true);
  return {
    title,
    description,
    alternates: alternates(locale, path),
    // Out of search while its season is settled (src/lib/indexPolicy.ts: seasonSettled), like the season's first report.
    ...(indexable && !loaded.seasonOver ? {} : { robots: { index: false, follow: true } }),
    openGraph: { type: "article", siteName: SITE_NAME, title, description, url: `/${locale}${path}`, locale: OG_LOCALE[locale], publishedTime: loaded.report.snapshot.date },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** A league's latest "what changed" report, with links to every earlier one. */
export default async function LatestOddsPage({ params }: { params: Params }) {
  const { locale, league } = await params;
  setRequestLocale(locale);
  reportReads("odds");
  const loaded = await loadReport(league);
  if (!loaded) notFound();
  return (
    <ClientMessages scope={SHARE_MENU_SCOPE}>
      <OddsReportView loaded={loaded} locale={locale} />
    </ClientMessages>
  );
}
