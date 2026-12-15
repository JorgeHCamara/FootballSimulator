import { getTranslations } from "next-intl/server";
import type { SiteLocale, ZoneKind } from "../config/leagues.ts";
import type { HeroTabData } from "../components/HeroSimulator.tsx";
import type { TitleCard } from "./homeHero.ts";
import type { HeroTab } from "./homeHub.ts";
import { percent } from "./clubText.ts";
import { zoneHex } from "../components/zones.ts";

/** The stripe on a row's left: the Champions League (and the Libertadores) blue, the Europa League amber, relegation red, any other place its zone's colour. */
const STRIPES: Partial<Record<ZoneKind, string>> = { championsLeague: "#3b82f6", libertadores: "#3b82f6", europaLeague: "#f59e0b", relegation: "#ef4444" };
const stripe = (zone: ZoneKind | undefined) => (zone ? (STRIPES[zone] ?? zoneHex(zone)) : undefined);

export async function heroFormatter(locale: SiteLocale) {
  const [t, odds] = await Promise.all([getTranslations({locale, namespace:"Home"}), getTranslations({locale, namespace:"Odds"})]);
  const status = (tab: HeroTab, card: TitleCard | undefined): HeroTabData["status"] => {
    if (!card) return { text: "", live: false };
    // "After Matchday 12" (the last round played in full: the odds reports' rounds).
    if (card.kind === "live") return { text: tab.round ? t("afterRound", { round: odds("round", { n: tab.round }) }) : t("simulating"), live: true };
    if (card.kind === "preseason") return { text: t("preseasonFavourites"), live: true };
    return { text: t("finalTable", { season: card.season }), live: false };
  };

  return (tab: HeroTab): HeroTabData => ({
    season: tab.card?.season ?? "",
    code: tab.league.code,
    label: tab.league.name,
    status: status(tab, tab.card),
    href: `/${tab.league.slug}`,
    rows: (tab.card?.rows ?? []).map((row) => ({
      team: { id: row.team.id, name: row.team.name, shortName: row.team.shortName, tla: row.team.tla, ...(row.team.crest ? { crest: row.team.crest } : {}) },
      position: row.position,
      ...(row.played !== undefined ? { played: row.played } : {}),
      ...(row.goalDifference !== undefined ? { goalDifference: row.goalDifference } : {}),
      points: row.points,
      ...(row.chance !== undefined ? { chance: percent(row.chance, locale) } : {}),
      // The bar is the chance itself; a sliver keeps a tiny chance visible.
      bar: row.chance ? Math.max(2, Math.round(row.chance * 100)) : 0,
      ...(stripe(row.zone) ? { stripe: stripe(row.zone) } : {}),
    })),
    ...(tab.sim ? { sim: true as const } : {}),
  });

}
