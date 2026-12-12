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
 * Out of search (the latest round's page is the /odds page's twin), so not stored as an ISR page (choice F,
 * src/lib/costChoices.ts: CDN_ONLY_NOINDEX_PAGES): rendered on request and kept by the CDN for ROUND_CDN_SECONDS, whose
 * header next.config.ts sets (src/lib/noindexCdn.ts). A past round reads only its snapshots and its archive entry
 * (src/lib/oddsArchive.ts, kept 30 days in the data cache); the season's latest round reads the league's kept data.
 * Next only takes a literal here: with the choice off, this goes back to a `revalidate` export of 2592000
 * (ARCHIVE_KEEP_SECONDS). Its movers-image and opengraph-image are routes of their own, with their own clocks.
 */
export const dynamic = "force-dynamic";

type Params = Promise<{ locale: string; league: string; round: string }>;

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
