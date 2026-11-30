import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdSlot } from "../../components/AdSlot.ts";
import { CompetitionChips } from "../../components/CompetitionChips.tsx";
import { Faq } from "../../components/Faq.tsx";
import { HomeCompetitions } from "../../components/HomeCompetitions.tsx";
import { HomeGameModes } from "../../components/HomeGameModes.tsx";
import { HomeHero } from "../../components/HomeHero.tsx";
import { HomeHow } from "../../components/HomeHow.tsx";
import { HomeLatestOdds } from "../../components/HomeLatestOdds.tsx";
import { HomeMovers } from "../../components/HomeMovers.tsx";
import { HomeNextUp } from "../../components/HomeNextUp.tsx";
import { JsonLd } from "../../components/JsonLd.tsx";
import { COMPETITIONS } from "../../config/competitions.ts";
import type { SiteLocale } from "../../config/leagues.ts";
import { featuredLeague } from "../../lib/homeHero.ts";
import { firstNextUp, heroLeagues, heroTab, loadLeague, loadOddsCards, moverRows, reportLeagues } from "../../lib/homeHub.ts";
import { loadReport } from "../../lib/oddsPage.ts";
import { HREFLANG, SITE_NAME, SITE_URL, faqJsonLd, type FaqItem } from "../../lib/site.ts";
import { requireLocale } from "../../lib/localeGuard.ts";
import { pageClock } from "../../lib/sharedOutlook.ts";

/**
 * The "Matchday Hub" (src/lib/homeHub.ts). The hero's card reads three
 * leagues' data and outlooks (the Premier League, LaLiga and the Brasileirão)
 * and "Latest odds" eight leagues' latest reports, all as their own pages read
 * them, so the page carries those leagues' tags (src/lib/sharedOutlook.ts,
 * src/lib/oddsPage.ts) and is rebuilt when their results change
 * (/api/revalidate/leagues) or a new round's snapshots are published. Nothing
 * else on it moves with time (the quiz card doesn't read today's quiz, which
 * would make the page change daily), so its own clock is only the safety net every page
 * of the league has (six hours; the league's data is kept an hour without the
 * route, and the page with it: leagueDataKeepSeconds). Its own literal is the longest it may go (Next only takes a literal here): what it
 * reads sets the real clock, six hours (24 with choice A, src/lib/costChoices.ts: the
 * league's data and the outlook marker are kept that long, and a page follows the
 * shortest-lived entry it reads).
 */
export const revalidate = 86400;
/** Room for the featured league's outlook on a cold server (shared with its league and club pages). */
export const maxDuration = 60;

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  // Not a language (/favicon.ico, /wp-login.php…): a 404 before anything is read (src/lib/localeGuard.ts).
  requireLocale(locale);
  setRequestLocale(locale);
  // The safety net whatever its leagues' data does (a render that loads none reads no other entry): see pageClock.
  await pageClock("home");
  const lang = locale as SiteLocale;
  const t = await getTranslations("Home");
  const meta = await getTranslations("Metadata");
  const faq = (await getTranslations("Faq")).raw("home") as FaqItem[];

  // The hero's leagues (each once per render, shared with "Next up"), the featured league's latest report and the odds cards.
  const featured = featuredLeague(lang);
  const loads = await Promise.all(heroLeagues(lang).map((l) => loadLeague(l.code)));
  const [report, oddsCards] = await Promise.all([loadReport(featured.slug).catch(() => undefined), loadOddsCards()]);
  const tabs = loads.map((load) => heroTab(load));
  const next = firstNextUp(loads);
  const movers = report?.latest ? moverRows(report.report) : [];

  return (
    <div className="space-y-7 md:space-y-10">
      <JsonLd
        data={[
          {
            "@type": "WebSite",
            "@id": `${SITE_URL}/#website`,
            name: SITE_NAME,
            alternateName: ["Foot Simu", "Football Simulator"],
            url: `${SITE_URL}/${locale}`,
            inLanguage: HREFLANG[locale],
            publisher: { "@id": `${SITE_URL}/#organization` },
          },
          {
            "@type": "Organization",
            "@id": `${SITE_URL}/#organization`,
            name: SITE_NAME,
            url: SITE_URL,
            logo: `${SITE_URL}/icon.svg`,
          },
          {
            "@type": "WebApplication",
            name: `${SITE_NAME} – ${t("heading")}`,
            url: `${SITE_URL}/${locale}`,
            description: meta("homeDescription", { count: COMPETITIONS.length }),
            applicationCategory: "GameApplication",
            applicationSubCategory: "Sports simulation",
            operatingSystem: "Web",
            inLanguage: HREFLANG[locale],
            isAccessibleForFree: true,
            offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          },
          faqJsonLd(faq),
        ]}
      />

      {/* The most followed competitions, under the header. */}
      <CompetitionChips locale={lang} />

      {/* The hero: the page's one H1, the buttons and the three leagues' simulator card. */}
      <HomeHero locale={lang} tabs={tabs} />

      {/* "Next up" and, beside it on desktops, the rail: its ad slot (nothing unless turned on) and the biggest movers. */}
      {(next || movers.length > 0) && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          {next && <HomeNextUp next={next} locale={lang} />}
          <aside className="flex flex-col gap-[18px] lg:sticky lg:top-[84px]">
            <AdSlot kind="rail" />
            {report && movers.length > 0 && <HomeMovers loaded={report} rows={movers} locale={lang} />}
          </aside>
        </div>
      )}

      <AdSlot kind="inContent" />

      {oddsCards.length > 0 && <HomeLatestOdds cards={oddsCards} total={reportLeagues().length} locale={lang} />}

      <HomeGameModes />

      <HomeCompetitions locale={lang} />

      <HomeHow />

      <Faq title={(await getTranslations("Seo"))("faqTitle")} items={faq} />
    </div>
  );
}
