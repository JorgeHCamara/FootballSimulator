import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClientMessages } from "../../../components/ClientMessages.tsx";
import { Flag } from "../../../components/Flag.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { JsonLd } from "../../../components/JsonLd.tsx";
import { IntentLink } from "../../../components/IntentLink.tsx";
import { getLeagueByCode } from "../../../config/leagues.ts";
import { PollHub } from "../../../components/PollHub.tsx";
import { BATTLES } from "../../../config/battles.ts";
import { POLLS } from "../../../config/polls.ts";
import { POLL_SCOPE } from "../../../i18n/clientMessages.ts";
import { requireLocale } from "../../../lib/localeGuard.ts";
import { alternates, OG_LOCALE, SITE_NAME, SITE_URL, twitterCard } from "../../../lib/site.ts";
import "./polls.css";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  requireLocale(locale);
  const t = await getTranslations({ locale, namespace: "Polls" });
  const title = t("seoTitle");
  const description = t("description");
  return {
    title, description, alternates: alternates(locale, "/polls"),
    openGraph: { title, description, url: `/${locale}/polls`, locale: OG_LOCALE[locale], type: "website", siteName: SITE_NAME },
    twitter: twitterCard({ title, description }),
  };
}

export default async function PollsPage({ params }: Props) {
  const { locale } = await params;
  requireLocale(locale);
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "Polls" });
  const url = `${SITE_URL}/${locale}/polls`;
  const b = await getTranslations({ locale, namespace: "Battles" });
  return (
    <>
      <JsonLd data={{
        "@type": "CollectionPage", url, inLanguage: locale,
        name: t("seoTitle"), description: t("description"),
        mainEntity: {
          "@type": "ItemList",
          itemListOrder: "https://schema.org/ItemListUnordered",
          itemListElement: [
            ...BATTLES.map(({ id, clubs }) => ({
              id, name: `${clubs[0].name} vs ${clubs[1].name} · ${b(`questions.${id}`)}`,
            })),
            ...POLLS.map(({ id, league, season, code }) => ({ id, name: t("question", { league, season, code }) })),
          ].map(({ id, name }, i) => ({ "@type": "ListItem", position: i + 1, url: `${url}#${id}`, name })),
        },
      }} />
      <ClientMessages scope={POLL_SCOPE}>
        <PollHub polls={POLLS}>
          <section aria-labelledby="poll-guide" className="poll-guide">
            <h2 id="poll-guide">{t("guideTitle")}</h2>
            <div className="poll-guide-body">
              <div>
                {(["support", "voting", "results"] as const).map(topic => (
                  <details key={topic}>
                    <summary>{t(`guide.${topic}.title`)}<Icon name="chevron-down" size={17} /></summary>
                    <p>{t(`guide.${topic}.text`)}</p>
                  </details>
                ))}
              </div>
              <ul>
                {POLLS.map(({ code, league, country }) => (
                  <li key={code}>
                    <IntentLink href={`/${getLeagueByCode(code)!.slug}`}>
                      <Flag code={country} width={21} />
                      {t("simulator", { league, code })}
                      <Icon name="arrow-right" size={17} />
                    </IntentLink>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </PollHub>
      </ClientMessages>
    </>
  );
}
