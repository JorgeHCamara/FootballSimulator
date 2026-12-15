import styles from "./career.module.css";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClientMessages } from "../../../components/ClientMessages.tsx";
import { CareerGame, type CareerCountry } from "../../../components/career/CareerGame.tsx";
import { Faq } from "../../../components/Faq.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { JsonLd } from "../../../components/JsonLd.tsx";
import { LEAGUES } from "../../../config/leagues.ts";
import { CAREER_SCOPE } from "../../../i18n/clientMessages.ts";
import { ORIGINS } from "../../../lib/career/origins.ts";
import { flagSpriteUrl } from "../../../lib/flagSprite.tsx";
import { HREFLANG, SITE_URL, OG_LOCALE, SITE_NAME, alternates, faqJsonLd, type FaqItem } from "../../../lib/site.ts";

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
  const drives = t.raw("drives") as { title: string; text: string }[];
  const rules = t.raw("rules") as string[];
  const faq = t.raw("faq") as FaqItem[];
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
        faqJsonLd(faq),
      ]} />
      <header className={styles.hero} data-testid="career-hero">
        <span><Icon name="trophy" size={15} /> {t("badge")}</span>
        <h1>{t("heading")}</h1>
        <p>{t("intro")}</p>
      </header>
      <div id="play" className="scroll-mt-4">
        <ClientMessages scope={CAREER_SCOPE}>
          <CareerGame dataUrl={process.env.NEXT_PUBLIC_CAREER_DATA ?? ""} sprite={flagSpriteUrl()} countries={careerCountries()}>
            <section className="lp-card p-4" aria-labelledby="career-how">
              <h2 id="career-how" className="lp-h2 text-base">
                {t("howTitle")}
              </h2>
              <ol className="career-steps mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {how.map((step, i) => (
                  <li key={step.title}>
                    <h3>
                      <span aria-hidden>
                        {i + 1}
                      </span>
                      {step.title}
                    </h3>
                    <p>{step.text}</p>
                  </li>
                ))}
              </ol>
            </section>
            <section className="lp-card p-4" aria-labelledby="career-drives">
              <h2 id="career-drives" className="lp-h2 text-base">
                {t("drivesTitle")}
              </h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {drives.map((item) => (
                  <div key={item.title}>
                    <h3 className="text-sm font-bold text-zinc-900 dark:text-white">{item.title}</h3>
                    <p className="career-description mt-0.5">{item.text}</p>
                  </div>
                ))}
              </div>
            </section>
            <section className="lp-card p-4" aria-labelledby="career-rules">
              <h2 id="career-rules" className="lp-h2 text-base">
                {t("rulesTitle")}
              </h2>
              <ul className="career-description mt-2 space-y-1.5">
                {rules.map((rule) => (
                  <li key={rule} className="flex items-start gap-2">
                    <Icon name="check" size={14} className="mt-0.5 shrink-0 text-pitch-600" />
                    {rule}
                  </li>
                ))}
              </ul>
            </section>
            <Faq title={t("faqTitle")} items={faq} />
          </CareerGame>
        </ClientMessages>
      </div>
    </div>
  );
}
