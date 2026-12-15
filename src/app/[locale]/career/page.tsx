import styles from "./career.module.css";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClientMessages } from "../../../components/ClientMessages.tsx";
import { CareerGame, type CareerCountry } from "../../../components/career/CareerGame.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { JsonLd } from "../../../components/JsonLd.tsx";
import { LEAGUES } from "../../../config/leagues.ts";
import { CAREER_SCOPE } from "../../../i18n/clientMessages.ts";
import { ORIGINS } from "../../../lib/career/origins.ts";
import { flagSpriteUrl } from "../../../lib/flagSprite.tsx";
import { HREFLANG, SITE_URL, OG_LOCALE, SITE_NAME, alternates } from "../../../lib/site.ts";

/**
 * FootSimu Career (issue #267): a football career from 16 to retirement, played in the browser. Static: the page
 * carries the game's words and the countries; the clubs' data is a static file of its own (public/career, see
 * src/lib/career/buildData.ts), fetched when a game starts.
 */
export const dynamic = "force-static";

const image = `${SITE_URL}/career-cover.webp`;

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "CareerPage" });
  const title = t("metaTitle");
  const description = t("metaDescription");
  return {
    title,
    description,
    alternates: alternates(locale, "/career"),
    robots: { index: true, follow: true, "max-image-preview": "large" },
    openGraph: { type: "website", siteName: SITE_NAME, title, description, url: `/${locale}/career`, locale: OG_LOCALE[locale], images: [{ url: image, width: 768, height: 1152, alt: t("title") }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

/** The player's countries: each domestic league's, once, in the site's order. */
function careerCountries(): CareerCountry[] {
  const seen = new Map<string, string>();
  for (const league of LEAGUES) if (!league.continental && !seen.has(league.country)) seen.set(league.country, league.flag);
  for (const [country, origin] of Object.entries(ORIGINS)) if (seen.has(origin.host)) seen.set(country, origin.flag);
  return [...seen].map(([country, flag]) => ({ country, flag }));
}

export default async function Page({ params }: { params: Params }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("CareerPage");
  const how = t.raw("how") as { title: string; text: string }[];
  const icons = ["flag", "shield", "git-compare-arrows", "trophy"] as const;
  return (
    <div className={`space-y-4 ${styles.page}`} data-testid="career-page">
      <JsonLd data={[
        {
          "@type": ["VideoGame", "WebApplication"],
          name: t("title"),
          description: t("metaDescription"),
          url: `${SITE_URL}/${locale}/career`,
          image,
          inLanguage: HREFLANG[locale],
          publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
          applicationCategory: "GameApplication",
          operatingSystem: "Any",
          gamePlatform: "Web browser",
          playMode: "https://schema.org/SinglePlayer",
          isAccessibleForFree: true,
          offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
        },
      ]} />
      <h1 className="sr-only" data-testid="career-hero">{t("heading")}</h1>
      <div id="play" className="scroll-mt-4">
        <ClientMessages scope={CAREER_SCOPE}>
          <CareerGame dataUrl={process.env.NEXT_PUBLIC_CAREER_DATA ?? ""} sprite={flagSpriteUrl()} countries={careerCountries()}>
            <section className={styles.guide} aria-labelledby="career-how">
              <h2 id="career-how">{t("howTitle")}</h2>
              <ol>
                {how.map((step, i) => (
                  <li key={step.title}>
                    <span aria-hidden="true"><Icon name={icons[i]!} size={23} /></span>
                    <div>
                      <h3>{step.title}</h3>
                      <p>{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </CareerGame>
        </ClientMessages>
      </div>
    </div>
  );
}
