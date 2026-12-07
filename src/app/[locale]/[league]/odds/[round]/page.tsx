import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ClientMessages } from "../../../../../components/ClientMessages.tsx";
import { OddsReportView } from "../../../../../components/OddsReportView.tsx";
import { SHARE_MENU_SCOPE } from "../../../../../i18n/clientMessages.ts";
import { reportMetadata } from "../../../../../lib/oddsText.ts";
import { loadReport } from "../../../../../lib/oddsPage.ts";
import { latestReportPath, roundFromParam } from "../../../../../lib/oddsReports.ts";
import { reportIndexing } from "../../../../../lib/indexPolicy.ts";
import { OG_LOCALE, SITE_NAME, alternates } from "../../../../../lib/site.ts";
import { reportReads } from "../../../../../lib/reportReads.ts";

/**
 * A past round's report doesn't change: it reads only its snapshots and its
 * archive entry (src/lib/oddsArchive.ts, kept as long as this), so it's kept
 * for 30 days (ARCHIVE_KEEP_SECONDS) unless its archive tag is expired, and
 * isn't rebuilt by new results. The season's latest round reads the league's
 * live data instead, whose own revalidate (six hours, an hour without the
 * revalidation route) and tags rebuild it as before: a page is kept no longer
 * than the shortest of what it reads. Each deployment still starts afresh.
 */
export const revalidate = 2592000;

type Params = Promise<{ locale: string; league: string; round: string }>;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, league, round } = await params;
  const n = roundFromParam(round);
  const loaded = n === undefined ? undefined : await loadReport(league, n);
  if (!loaded) return {};
  const { title, description, path } = await reportMetadata(loaded, locale, false);
  // Which rounds search engines are pointed at (src/lib/indexPolicy.ts): the latest round's page is the /odds
  // page's twin (its canonical and hreflang point there), the two rounds before it are indexable, the rest not.
  const indexing = reportIndexing({ round: loaded.report.snapshot.round, latestRound: loaded.latestRound, first: !loaded.report.previous });
  return {
    title,
    description,
    alternates: alternates(locale, indexing === "latest" ? latestReportPath(loaded.league) : path),
    ...(indexing === "noindex" || !loaded.report.previous ? { robots: { index: false, follow: true } } : {}),
    openGraph: { type: "article", siteName: SITE_NAME, title, description, url: `/${locale}${path}`, locale: OG_LOCALE[locale], publishedTime: loaded.report.snapshot.date },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** One round's "what changed" report (/{league}/odds/matchday-11). */
export default async function RoundOddsPage({ params }: { params: Params }) {
  const { locale, league, round } = await params;
  setRequestLocale(locale);
  reportReads("odds-round");
  const n = roundFromParam(round);
  const loaded = n === undefined ? undefined : await loadReport(league, n);
  if (!loaded) notFound();
  return (
    <ClientMessages scope={SHARE_MENU_SCOPE}>
      <OddsReportView loaded={loaded} locale={locale} />
    </ClientMessages>
  );
}
