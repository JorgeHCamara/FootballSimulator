import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClientMessages } from "../../../../components/ClientMessages.tsx";
import { HeadToHead } from "../../../../components/HeadToHead.tsx";
import { BATTLES, battleName } from "../../../../config/battles.ts";
import { BATTLE_SCOPE } from "../../../../i18n/clientMessages.ts";
import { requireLocale } from "../../../../lib/localeGuard.ts";
import { battleScore } from "../../../../lib/pollStore.ts";
import { alternates, OG_LOCALE, SITE_NAME, SITE_URL, twitterCard } from "../../../../lib/site.ts";

type Props = { params: Promise<{ locale: string; id: string }> };
export const dynamic = "force-dynamic";

async function matchup(params: Props["params"]) {
  const { locale, id } = await params;
  requireLocale(locale);
  const battle = BATTLES.find(item => item.id === id);
  if (!battle) notFound();
  return { locale, battle };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, battle } = await matchup(params);
  const [t, score] = await Promise.all([
    getTranslations({ locale, namespace: "Battles" }), battleScore(battle, locale),
  ]);
  const path = `/head-to-head/${battle.id}`;
  const url = `${SITE_URL}/${locale}${path}`;
  const title = `${battleName(battle)} · ${t("tab")}`;
  const description = `${t("questions." + battle.id)} · ${score?.join(" – ") ?? t("challenge")}`;
  const images = [{ url: url + "/opengraph-image", width: 1200, height: 630, alt: `${title} · ${description}` }];
  return {
    title, description, alternates: alternates(locale, path),
    openGraph: { title, description, url, images, type: "website", siteName: SITE_NAME, locale: OG_LOCALE[locale] },
    twitter: twitterCard({ title, description, images }),
  };
}

export default async function SharedBattle({ params }: Props) {
  const { locale, battle } = await matchup(params);
  setRequestLocale(locale);
  return <ClientMessages scope={BATTLE_SCOPE}><HeadToHead battleId={battle.id} /></ClientMessages>;
}
