import { getTranslations } from "next-intl/server";
import { BATTLES } from "../../../../../config/battles.ts";
import { routing } from "../../../../../i18n/routing.ts";
import { renderBattleCard } from "../../../../../lib/battleCard.tsx";
import { cardNotFound } from "../../../../../lib/cardCache.ts";
import { battleScore } from "../../../../../lib/pollStore.ts";

export async function GET(_request: Request, { params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const battle = BATTLES.find(item => item.id === id);
  if (!battle || !routing.locales.some(lang => lang === locale)) return cardNotFound();
  const [t, score] = await Promise.all([
    getTranslations({ locale, namespace: "Battles" }), battleScore(battle, locale),
  ]);
  return renderBattleCard(battle, t("questions." + id), score);
}
