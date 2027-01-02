import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClientMessages } from "../../../components/ClientMessages.tsx";
import { HeadToHead } from "../../../components/HeadToHead.tsx";
import { JsonLd } from "../../../components/JsonLd.tsx";
import { BATTLES, battleName } from "../../../config/battles.ts";
import { BATTLE_SCOPE } from "../../../i18n/clientMessages.ts";
import { requireLocale } from "../../../lib/localeGuard.ts";
import { alternates, OG_LOCALE, SITE_NAME, SITE_URL, twitterCard } from "../../../lib/site.ts";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  requireLocale(locale);
  const t = await getTranslations({ locale, namespace: "Battles" });
  const title = t("seoTitle");
  const description = t("description");
  return {
    title, description, alternates: alternates(locale, "/head-to-head"),
    openGraph: { title, description, url: `/${locale}/head-to-head`, locale: OG_LOCALE[locale], type: "website", siteName: SITE_NAME },
    twitter: twitterCard({ title, description }),
  };
}

export default async function HeadToHeadPage({ params }: Props) {
  const { locale } = await params;
  requireLocale(locale);
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "Battles" });
  const url = `${SITE_URL}/${locale}/head-to-head`;
  return <>
    <JsonLd data={{
      "@type": "CollectionPage", url, inLanguage: locale,
      name: t("seoTitle"), description: t("description"),
      mainEntity: {
        "@type": "ItemList",
        itemListOrder: "https://schema.org/ItemListUnordered",
        itemListElement: BATTLES.map((battle, i) => ({
          "@type": "ListItem", position: i + 1, url: `${url}/${battle.id}`,
          name: `${battleName(battle)} · ${t(`questions.${battle.id}`)}`,
        })),
      },
    }} />
    <ClientMessages scope={BATTLE_SCOPE}><HeadToHead /></ClientMessages>
  </>;
}
