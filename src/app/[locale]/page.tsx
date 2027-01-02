import { unstable_cache } from "next/cache.js";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdSlot } from "../../components/AdSlot.ts";
import { ClientMessages } from "../../components/ClientMessages.tsx";
import { HomeFaq } from "../../components/HomeGuide.tsx";
import { HomeCompetitions } from "../../components/HomeCompetitions.tsx";
import { HomeFanMoments } from "../../components/HomeFanMoments.tsx";
import { HomeGameModes } from "../../components/HomeGameModes.tsx";
import { HomeHero, QuickSimulator } from "../../components/HomeHero.tsx";
import { HomeHow } from "../../components/HomeHow.tsx";
import { HomeLatestOdds } from "../../components/HomeLatestOdds.tsx";
import { NextUpHub } from "../../components/NextUpHub.tsx";
import { JsonLd } from "../../components/JsonLd.tsx";
import { COMPETITIONS } from "../../config/competitions.ts";
import type { SiteLocale } from "../../config/leagues.ts";
import { HOME_NEXT_UP_SCOPE } from "../../i18n/clientMessages.ts";
import { fanCardState } from "../../lib/fanLeagueStore.ts";
import { homeFanMoments } from "../../lib/homeFanMoments.ts";
import { featuredLeague } from "../../lib/homeHero.ts";
import { heroLeagues, heroTab, loadLeague, loadOddsCards, reportLeagues } from "../../lib/homeHub.ts";
import { homeNextUpView } from "../../lib/nextUpView.ts";
import { HREFLANG, ORGANIZATION_SAME_AS, SITE_NAME, SITE_URL, faqJsonLd, type FaqItem } from "../../lib/site.ts";
import { requireLocale } from "../../lib/localeGuard.ts";
import { untracked } from "../../lib/untrackedRead.ts";
import "../../components/home-discovery.css";
import "../../components/home.css";
import { reportReads } from "../../lib/reportReads.ts";

/**
 * The "Matchday Hub" (src/lib/homeHub.ts). The hero's card reads three
 * leagues' data and outlooks (the Premier League, LaLiga and the Brasileirão),
 * "Next up" and "Biggest movers" the featured one's next round and latest
 * report, or in its off-season the next one's (src/lib/nextUpView.ts; another competition picked there comes from
 * /api/next-round in the browser), and "Latest odds" eight leagues' latest
 * reports, the same cached entries
 * their own pages read, but untracked (src/lib/untrackedRead.ts): the page
 * carries none of their tags, so a new result or a new round's snapshots in
 * any of those leagues doesn't rewrite it (in three languages). It's rebuilt
 * on its own clock instead, every hour (issue #240: it was 30 minutes), from
 * whatever those entries hold then: its live tables, games and odds are at most
 * 60 minutes behind the leagues' own pages. Fan Leagues uses the same hourly
 * clock, sharing five public highlights across the three languages. A page
 * with only invitations retries after a minute instead (including at deploy).
 */
export const revalidate = 3600;

/** Room for the featured league's outlook on a cold server (shared with its league and club pages). */
export const maxDuration = 60;

// A fresh key each UTC hour avoids serving the previous hour's stale result
// for another entire ISR cycle. Never cache a visitor's private FanState.
const fanHighlights = unstable_cache(
  async (_hour: number) => {
    const moments = homeFanMoments(await fanCardState());
    // Reject before unstable_cache writes an invitation-only result for the hour.
    if (moments.every(m => m.kind === "invite")) throw new Error("No live fan highlights");
    return moments;
  },
  ["home-fan-moments-v3"], { revalidate: 3600 },
);

// Keep this read tracked so Next lowers the page's ISR interval only on fallback.
const fanInvitations = unstable_cache(
  async () => homeFanMoments(),
  ["home-fan-invitations"], { revalidate: 60 },
);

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

  // The hero's leagues (each once per render, shared with "Next up") and the odds cards.
  const featured = featuredLeague(lang);
  // Untracked: the page keeps its hourly clock, not the leagues' tags (see above).
  const [loads, oddsCards, moments] = await Promise.all([
    untracked(() =>
      Promise.all(heroLeagues(lang).map((l) => loadLeague(l.code))),
    ),
    untracked(() => loadOddsCards()),
    fanHighlights(Math.floor(Date.now() / 3600000)).catch(() => fanInvitations()),
  ]);
  const tabs = loads.map((load) => heroTab(load));
  // "Next up" and "Biggest movers": the featured league's next round and latest report or, in its off-season, the
  // next hero league's own. Another competition picked there is read in the browser from /api/next-round (cache
  // only, kept by the CDN), never here.
  const nextUp = (await untracked(() => homeNextUpView(loads, lang))) ?? null;

  return (
    <div className="home">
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
            sameAs: [...ORGANIZATION_SAME_AS],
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

      <ClientMessages scope={HOME_NEXT_UP_SCOPE}>
        <HomeHero />
        <HomeFanMoments locale={lang} moments={moments} />
        <HomeGameModes />
        <QuickSimulator locale={lang} tabs={tabs} />
        <NextUpHub initial={nextUp} defaultSlug={nextUp?.slug ?? featured.slug} rail={<AdSlot kind="rail" />} />
        <AdSlot kind="inContent" />
      </ClientMessages>

      <HomeCompetitions locale={lang} />

      {oddsCards.length > 0 && <HomeLatestOdds cards={oddsCards} total={reportLeagues().length} locale={lang} />}

      <HomeHow />

      <HomeFaq expand={t("expandAll")} collapse={t("collapseAll")} title={(await getTranslations("Seo"))("faqTitle")} items={faq} />
    </div>
  );
}
