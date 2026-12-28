import "./start.css";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClientMessages } from "../../../components/ClientMessages.tsx";
import { MyWorld } from "../../../components/MyWorld.tsx";
import { PastWinnersProvider } from "../../../components/PastWinnersProvider.tsx";
import { WorldHero } from "../../../components/WorldHero.tsx";
import { WorldPlayingFlag } from "../../../components/WorldPlayingFlag.tsx";
import type { SiteLocale } from "../../../config/leagues.ts";
import { MY_WORLD_SCOPE } from "../../../i18n/clientMessages.ts";
import { WORLD_START_PATH, worldWinnersUrl } from "../../../lib/worldStatic.ts";
import { MY_WORLD_LISTED, OG_LOCALE, SITE_NAME, alternates, twitterCard } from "../../../lib/site.ts";
import { PLAY_ANCHOR } from "../../../lib/worldHero.ts";

/**
 * Static (issue #179): the page carries no data. The live data a new world starts from and the leagues' real Past
 * Winners are static files of their own (src/app/data/my-world), read by the browser when a world needs them.
 */
export const dynamic = "force-static";

type Params = Promise<{ locale: string }>;
const langOf = (locale: string) => (["en", "pt", "es"].includes(locale) ? locale : "en") as SiteLocale;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "World" });
  const title = t("metaTitle");
  const description = t("metaDescription");
  return {
    title,
    description,
    alternates: alternates(locale, "/my-world"),
    // Unlisted while it is reworked: not indexed either.
    ...(MY_WORLD_LISTED ? {} : { robots: { index: false, follow: true } }),
    openGraph: { type: "website", siteName: SITE_NAME, title, description, url: `/${locale}/my-world`, locale: OG_LOCALE[locale] },
    twitter: twitterCard({ title, description }),
  };
}

/** My World: the game mode's page (the game itself runs in the browser, see MyWorld). */
export default async function Page({ params }: { params: Params }) {
  const { locale } = await params;
  setRequestLocale(locale);
  // Each league's real Past Winners: a static file, its address with a hash of its content (src/lib/worldStatic.ts).
  const winnersUrl = worldWinnersUrl();
  return (
    // The early save check sets data-world-playing on this wrapper before hydration.
    <div className="world-screen" data-testid="my-world" suppressHydrationWarning>
      {/* A world already being played: the hero goes, its H1 kept for screen readers (before the hero, so it never shows). */}
      <WorldPlayingFlag />
      {/* The hero: the page's one H1, the mode in a few words and the guide. */}
      <WorldHero />
      {/* The game's own words, the league simulator's (its fixtures and dice) and the cups': the rest of the site's client messages aren't needed inside it. */}
      <div id={PLAY_ANCHOR} className="scroll-mt-4">
        <ClientMessages scope={MY_WORLD_SCOPE}>
          <PastWinnersProvider url={winnersUrl}>
            <MyWorld packUrl={WORLD_START_PATH} locale={langOf(locale)} />
          </PastWinnersProvider>
        </ClientMessages>
      </div>
    </div>
  );
}
