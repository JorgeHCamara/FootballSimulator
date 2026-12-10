import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClientMessages } from "../../../components/ClientMessages.tsx";
import { CareerGame, type CareerCountry } from "../../../components/career/CareerGame.tsx";
import { Faq } from "../../../components/Faq.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { JsonLd } from "../../../components/JsonLd.tsx";
import { LEAGUES } from "../../../config/leagues.ts";
import { CAREER_SCOPE } from "../../../i18n/clientMessages.ts";
import { flagSpriteUrl } from "../../../lib/flagSprite.tsx";
import { CAREER_LISTED, OG_LOCALE, SITE_NAME, alternates, faqJsonLd, type FaqItem } from "../../../lib/site.ts";

/**
 * FootSimu Career (issue #267): a football career from 16 to retirement, played in the browser. Static: the page
 * carries the game's words and the countries; the clubs' data is a static file of its own (public/career, see
 * src/lib/career/buildData.ts), fetched when a game starts. Unlisted while CAREER_LISTED is off.
 */
export const dynamic = "force-static";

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
    // Unlisted while it is built: not indexed either.
    ...(CAREER_LISTED ? {} : { robots: { index: false, follow: true } }),
    openGraph: { type: "website", siteName: SITE_NAME, title, description, url: `/${locale}/career`, locale: OG_LOCALE[locale] },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** The player's countries: each domestic league's, once, in the site's order. */
function careerCountries(): CareerCountry[] {
  const seen = new Map<string, string>();
  for (const league of LEAGUES) if (!league.continental && !seen.has(league.country)) seen.set(league.country, league.flag);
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
    <div className="space-y-4" data-testid="career-page">
      <JsonLd data={faqJsonLd(faq)} />
      <section className="lp-card px-4 py-4" data-testid="career-hero">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pitch-600 text-white shadow-sm" aria-hidden>
            <Icon name="target" size={20} />
          </span>
          <div className="min-w-0 space-y-1.5">
            <p className="w-fit rounded-full border border-pitch-500/30 bg-pitch-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-pitch-700 dark:border-pitch-700 dark:bg-pitch-900/50 dark:text-pitch-100">{t("badge")}</p>
            <h1 className="text-xl font-extrabold tracking-tight text-zinc-900 sm:text-2xl dark:text-white">{t("title")}</h1>
            <p className="max-w-3xl text-sm leading-relaxed text-zinc-600 text-pretty dark:text-zinc-400">{t("intro")}</p>
            <a href="#play" className="inline-flex items-center gap-1.5 rounded-xl bg-pitch-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-pitch-700" data-testid="career-hero-start">
              <Icon name="play" size={14} />
              {t("startButton")}
            </a>
          </div>
        </div>
      </section>
      <div id="play" className="scroll-mt-4">
        <ClientMessages scope={CAREER_SCOPE}>
          <CareerGame dataUrl={process.env.NEXT_PUBLIC_CAREER_DATA ?? ""} sprite={flagSpriteUrl()} countries={careerCountries()} />
        </ClientMessages>
      </div>
      <section className="lp-card p-4" aria-labelledby="career-how">
        <h2 id="career-how" className="lp-h2 text-base">
          {t("howTitle")}
        </h2>
        <ol className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {how.map((step, i) => (
            <li key={step.title} className="rounded-xl border border-zinc-200/70 bg-zinc-50 p-3 dark:border-zinc-700/60 dark:bg-zinc-800/50">
              <h3 className="mb-1 flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-white">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-pitch-600 text-[11px] text-white" aria-hidden>
                  {i + 1}
                </span>
                {step.title}
              </h3>
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{step.text}</p>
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
              <p className="mt-0.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{item.text}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="lp-card p-4" aria-labelledby="career-rules">
        <h2 id="career-rules" className="lp-h2 text-base">
          {t("rulesTitle")}
        </h2>
        <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
          {rules.map((rule) => (
            <li key={rule} className="flex items-start gap-2">
              <Icon name="check" size={14} className="mt-0.5 shrink-0 text-pitch-600" />
              {rule}
            </li>
          ))}
        </ul>
      </section>
      <Faq title={t("faqTitle")} items={faq} />
    </div>
  );
}
