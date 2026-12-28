import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "../config/leagues.ts";
import { competitionCount } from "../lib/homeHero.ts";
import { COMPETITIONS_ANCHOR } from "../lib/homeAnchors.ts";
import { heroFormatter } from "../lib/heroView.ts";
import type { HeroTab } from "../lib/homeHub.ts";
import { HeroSimulator, type HeroLabels } from "./HeroSimulator.tsx";
import { Icon } from "./Icon.tsx";

export async function HomeHero() {
  const t = await getTranslations("Home");
  return (
    <section className="kickoff" data-testid="home-hero">
      <img className="kickoff-art" src="/volley.webp" width={2098} height={749} fetchPriority="high" alt="" />
      <div className="kickoff-copy">
        <h1 data-testid="hero-title">{t("headlineA")} <span>{t("headlineB")}</span></h1>
        <p data-testid="hero-subtitle">{t("lede", { count: competitionCount() })}</p>
        <div className="kickoff-actions">
          <a href="#simulator" className="kickoff-start" data-testid="hero-start">
            <Icon name="play" size={17} />{t("start")}
          </a>
          <a href={`#${COMPETITIONS_ANCHOR}`} className="kickoff-explore" data-testid="hero-explore">
            <Icon name="trophy" size={18} />{t("explore")}
          </a>
        </div>
      </div>
    </section>
  );
}

export async function QuickSimulator({ locale, tabs }: { locale: SiteLocale; tabs: HeroTab[] }) {
  const [t, world, sim, format] = await Promise.all([getTranslations("Home"), getTranslations("World"), getTranslations("Simulator"), heroFormatter(locale)]);
  const labels: HeroLabels = {
    tabs: t("tabsLabel"),
    failed: t("heroFailed"),
    change: t("heroChange"),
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

  return (
    <section className="quick-sim" id="simulator" tabIndex={-1} aria-labelledby="quick-title">
      <div className="quick-guide">
        <h2 className="section-title" id="quick-title">{t("quickTitle")}</h2>
        <p>{t("quickDesc")}</p>
        <ul data-testid="hero-trust">
          {[t("trustFree"), t("trustNoSignup"), world("hero.saved")].map(item => (
            <li key={item}><Icon name="check" size={16} />{item}</li>
          ))}
        </ul>
      </div>
      <HeroSimulator tabs={tabs.map(format)} labels={labels} locale={locale} />
    </section>
  );
}
