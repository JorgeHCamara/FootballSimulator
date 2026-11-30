import { getTranslations } from "next-intl/server";
import type { SiteLocale, ZoneKind } from "../config/leagues.ts";
import { Link } from "../i18n/navigation.ts";
import { percent } from "../lib/clubText.ts";
import { flagSpriteUrl } from "../lib/flagSprite.tsx";
import { competitionCount, heroLinks, type TitleCard } from "../lib/homeHero.ts";
import type { HeroTab } from "../lib/homeHub.ts";
import { MY_WORLD_LISTED } from "../lib/site.ts";
import { HeroSimulator, type HeroLabels, type HeroTabData } from "./HeroSimulator.tsx";
import { Icon } from "./Icon.tsx";
import { zoneHex } from "./zones.ts";

/** The tabs' short names (the leagues' own names, the same in every language). */
const TAB_NAMES: Record<string, string> = { PL: "Premier League", PD: "La Liga", BSA: "Brasileirão" };

/** The stripe on a row's left: the Champions League (and the Libertadores) blue, the Europa League amber, relegation red, any other place its zone's colour. */
const STRIPES: Partial<Record<ZoneKind, string>> = { championsLeague: "#3b82f6", libertadores: "#3b82f6", europaLeague: "#f59e0b", relegation: "#ef4444" };
const stripe = (zone: ZoneKind | undefined) => (zone ? (STRIPES[zone] ?? zoneHex(zone)) : undefined);

/**
 * The home page's hero, all server-rendered but the card's island: the pill,
 * the page's one H1 on two lines, the lede (counts from the config, the
 * featured league's season), the two buttons, the trust row, and the dark
 * simulator card (HeroSimulator) with its three leagues. Two columns from
 * lg (1fr / 1.18fr), one on phones and tablets.
 */
export async function HomeHero({ locale, tabs }: { locale: SiteLocale; tabs: HeroTab[] }) {
  const [t, world, sim, odds] = await Promise.all([getTranslations("Home"), getTranslations("World"), getTranslations("Simulator"), getTranslations("Odds")]);
  const featured = tabs[0]!;
  const links = heroLinks(featured.league, MY_WORLD_LISTED);
  const season = featured.card && featured.card.kind !== "lastSeason" ? featured.card.season : undefined;

  const status = (tab: HeroTab, card: TitleCard | undefined): HeroTabData["status"] => {
    if (!card) return { text: "", live: false };
    // "After Matchday 12" (the last round played in full: the odds reports' rounds).
    if (card.kind === "live") return { text: tab.round ? t("afterRound", { round: odds("round", { n: tab.round }) }) : t("simulating"), live: true };
    if (card.kind === "preseason") return { text: t("preseasonFavourites"), live: true };
    return { text: t("finalTable", { season: card.season }), live: false };
  };

  const data: HeroTabData[] = tabs.map((tab) => ({
    code: tab.league.code,
    label: TAB_NAMES[tab.league.code] ?? tab.league.name,
    flag: tab.league.flag,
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
  }));

  const labels: HeroLabels = {
    tabs: t("tabsLabel"),
    position: t("colPosition"),
    club: t("colClub"),
    played: t("colPlayed"),
    playedFull: t("colPlayedFull"),
    gd: t("colGd"),
    gdFull: t("colGdFull"),
    points: t("colPoints"),
    pointsFull: t("colPointsFull"),
    title: t("colTitle"),
    titleShort: sim("titleChance"),
    champion: t("colChampion"),
    simulate: sim("simulateRest"),
    loading: t("simLoading"),
    reset: t("resetLabel"),
    open: t("openSimulator"),
    simulated: t("simulatedStatus"),
    announce: t("simulatedAnnounce", { club: "{club}" }),
    resetAnnounce: t("resetAnnounce"),
    seasonOver: t("seasonOver"),
  };

  const trust = [t("trustFree"), t("trustNoSignup"), world("hero.saved"), t("trustLanguages")];

  return (
    <section className="grid items-center gap-6 pt-2 lg:grid-cols-[1fr_1.18fr] lg:gap-9 lg:pt-4" data-testid="home-hero">
      <div className="min-w-0">
        <p className="hero-badge" data-testid="hero-badge">
          <span className="home-pulse h-[7px] w-[7px] rounded-full bg-pitch-500 shadow-[0_0_0_3px_rgba(22,163,74,0.25)]" aria-hidden />
          {t("trustUpdated")}
        </p>
        <h1 className="hub-h1 mt-3 font-display font-extrabold text-slate-900 lg:mt-[18px] dark:text-white" data-testid="hero-title">
          <span className="block">{t("headlineA")}</span>
          <span className="block text-pitch-600 dark:text-green-400">{t("headlineB")}</span>
        </h1>
        <p className="mt-2.5 max-w-[520px] text-base text-slate-700 text-pretty lg:mt-4 lg:text-lg dark:text-zinc-300" data-testid="hero-subtitle">
          {t("lede", { count: competitionCount(), season: season ?? "" })}
        </p>
        <div className="mt-[18px] flex flex-col gap-3 sm:flex-row sm:flex-wrap lg:mt-[26px]" data-testid="hero-actions">
          {links.map((link) => (
            <Link
              key={link.testId}
              href={link.href}
              className={
                link.kind === "primary" ? "hero-cta hero-cta-main" : "hero-cta hero-cta-alt"
              }
              data-testid={link.testId}
            >
              <Icon name={link.kind === "primary" ? "play" : "globe"} size={18} className="shrink-0" />
              {link.kind === "primary" ? t("simulateFeatured") : t("startMyWorld")}
            </Link>
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1.5 text-[12.5px] font-medium text-slate-700 lg:mt-[18px] lg:gap-x-[18px] lg:text-[13.5px] dark:text-zinc-300" data-testid="hero-trust">
          {trust.map((item, i) => (
            <li key={item} className={`flex items-center gap-1.5 ${i === trust.length - 1 ? "max-sm:hidden" : ""}`}>
              <Icon name="check" size={16} className="shrink-0 text-pitch-600 dark:text-green-400" />
              {item}
            </li>
          ))}
        </ul>
      </div>
      <HeroSimulator tabs={data} labels={labels} sprite={flagSpriteUrl()} />
    </section>
  );
}
