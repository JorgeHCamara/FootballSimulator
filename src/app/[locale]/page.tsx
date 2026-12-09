import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdSlot } from "../../components/AdSlot.ts";
import { ClientMessages } from "../../components/ClientMessages.tsx";
import { CompetitionChips } from "../../components/CompetitionChips.tsx";
import { Faq } from "../../components/Faq.tsx";
import { HomeCompetitions } from "../../components/HomeCompetitions.tsx";
import { HomeGameModes } from "../../components/HomeGameModes.tsx";
import { HomeHero } from "../../components/HomeHero.tsx";
import { HomeHow } from "../../components/HomeHow.tsx";
import { HomeLatestOdds } from "../../components/HomeLatestOdds.tsx";
import { NextUpHub } from "../../components/NextUpHub.tsx";
import { JsonLd } from "../../components/JsonLd.tsx";
import { COMPETITIONS } from "../../config/competitions.ts";
import type { SiteLocale } from "../../config/leagues.ts";
import { HOME_NEXT_UP_SCOPE } from "../../i18n/clientMessages.ts";
import { featuredLeague } from "../../lib/homeHero.ts";
import { heroLeagues, heroTab, loadLeague, loadOddsCards, reportLeagues } from "../../lib/homeHub.ts";
import { homeNextUpView } from "../../lib/nextUpView.ts";
import { loadReport } from "../../lib/oddsPage.ts";
import { HREFLANG, SITE_NAME, SITE_URL, faqJsonLd, type FaqItem } from "../../lib/site.ts";
import { requireLocale } from "../../lib/localeGuard.ts";
import { untracked } from "../../lib/untrackedRead.ts";
import { reportReads } from "../../lib/reportReads.ts";

/**
 * The "Matchday Hub" (src/lib/homeHub.ts). The hero's card reads three
 * leagues' data and outlooks (the Premier League, LaLiga and the Brasileirão),
 * "Next up" and "Biggest movers" the featured one's next round and latest
 * report (src/lib/nextUpView.ts; another competition picked there comes from
 * /api/next-round in the browser), and "Latest odds" eight leagues' latest
 * reports, the same cached entries
 * their own pages read, but untracked (src/lib/untrackedRead.ts): the page
 * carries none of their tags, so a new result or a new round's snapshots in
 * any of those leagues doesn't rewrite it (in three languages). It's rebuilt
 * on its own clock instead, every hour (issue #240: it was 30 minutes), from
 * whatever those entries hold then: its live tables, games and odds are at most
 * 60 minutes behind the leagues' own pages. Nothing else on it moves with time (the quiz card
 * doesn't read today's quiz).
 */
export const revalidate = 3600;
/** Room for the featured league's outlook on a cold server (shared with its league and club pages). */
export const maxDuration = 60;

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  // Not a language (/favicon.ico, /wp-login.php…): a 404 before anything is read (src/lib/localeGuard.ts).
  requireLocale(locale);
  setRequestLocale(locale);
  reportReads("home");
  const lang = locale as SiteLocale;
  const t = await getTranslations("Home");
  const meta = await getTranslations("Metadata");
  const faq = (await getTranslations("Faq")).raw("home") as FaqItem[];

  // The hero's leagues (each once per render, shared with "Next up"), the featured league's latest report and the odds cards.
  const featured = featuredLeague(lang);
  // Untracked: the page keeps its hourly clock, not the leagues' tags (see above).
  const [loads, report, oddsCards] = await untracked(() =>
    Promise.all([Promise.all(heroLeagues(lang).map((l) => loadLeague(l.code))), loadReport(featured.slug).catch(() => undefined), loadOddsCards()]),
  );
  const tabs = loads.map((load) => heroTab(load));
  // "Next up" and "Biggest movers": the featured league's next round and latest report (read above), or, in its
  // off-season, the next hero league's round. Another competition picked there is read in the browser from
  // /api/next-round (cache only, kept by the CDN), never here.
  let nextUp = null;
  for (const load of loads) if (!nextUp) nextUp = (await untracked(() => homeNextUpView(load, report, lang))) ?? null;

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

      {/* "Next up" and, beside it on desktops (below on phones), the rail: its ad slot (nothing unless turned on) and the biggest movers. */}
      <ClientMessages scope={HOME_NEXT_UP_SCOPE}>
        <NextUpHub initial={nextUp} defaultSlug={nextUp?.slug ?? featured.slug} rail={<AdSlot kind="rail" />} />
      </ClientMessages>

      <AdSlot kind="inContent" />

      {oddsCards.length > 0 && <HomeLatestOdds cards={oddsCards} total={reportLeagues().length} locale={lang} />}

      <HomeGameModes />

      <HomeCompetitions locale={lang} />

      <HomeHow />

      <Faq title={(await getTranslations("Seo"))("faqTitle")} items={faq} />
    </div>
  );
}
