import { getTranslations } from "next-intl/server";
import { MY_WORLD_LISTED } from "../lib/site.ts";
import { worldFacts } from "../lib/worldHero.ts";
import { BATTLES, battleWeek } from "../config/battles.ts";
import { POLL_LIST } from "../config/pollList.ts";
import { FeaturedRivalry } from "./FeaturedRivalry.tsx";
import styles from "./gameModes.module.css";
import { IntentLink } from "./IntentLink.tsx";

/** Render the covers with the page so the links are usable even before hydration. */
export async function HomeGameModes() {
  const [t, world, nav, battles] = await Promise.all([
    getTranslations("Home"), getTranslations("World"), getTranslations("Nav"), getTranslations("Battles"),
  ]);
  const facts = worldFacts();
  const factsLine = [
    world("hero.countries", { count: facts.countries }), world("hero.leagues", { count: facts.leagues }),
    world("hero.cups", { count: facts.cups }), world("hero.saved"), world("hero.noSignup"),
  ];
  const modes = [
    ...(MY_WORLD_LISTED ? [{ href: "/my-world", title: nav("myWorld"), brief: t("worldBrief"), image: "mode-world", icon: "globe", action: t("worldAction"), theme: "world" } as const] : []),
    { href: "/career", title: nav("career"), brief: t("careerBrief"), image: "career-cover", icon: "shirt", action: t("careerAction"), theme: "career" },
    { href: "/fan-leagues", title: nav("fanLeagues"), brief: t("fanLeaguesBrief"), image: "fan-leagues", icon: "trophy", action: t("fansAction"), theme: "fans" },
    { href: "/quiz", title: t("quizTitle"), brief: t("quizBrief"), image: "mode-quiz", icon: "quiz", action: t("quizAction"), theme: "quiz" },
  ] as const;
  return (
    <section aria-labelledby="home-game-modes-title" data-testid="home-game-modes">
      <h2 id="home-game-modes-title" className="section-title">{t("gameModesTitle")}</h2>
      <div className={styles.grid}>
        {modes.map(({ href, title, brief, image, icon, action, theme }) => (
          <article key={href} className={styles.tile} data-testid={`home-${href.slice(1)}`}>
            <IntentLink href={href} className={`${styles.cover} ${styles[theme]}`}
              data-testid={`home-${href.slice(1)}-cta`} aria-describedby={theme === "world" ? "home-my-world-facts" : undefined}>
              <div className={styles.photo}><img src={`/${image}.webp`} alt="" loading="lazy" /></div>
              <div className={styles.copy}>
                <span className={styles.tag}><ModeIcon name={icon} /></span>
                <h3>{title}</h3>
                <p>{brief}</p>
                <span className={styles.go}>{action}<ModeIcon name="arr" /></span>
              </div>
            </IntentLink>
            {theme === "world" && <span className="sr-only" id="home-my-world-facts" data-testid="home-my-world-facts">{factsLine.join(" · ")}</span>}
          </article>
        ))}
        <article className={styles.polls} data-testid="home-polls-mode">
          <FeaturedRivalry initialWeek={battleWeek()} />
          <div className={styles.lead}>
            <h3>{t("pollMode")}</h3>
            <p>{t("pollBrief")}</p>
          </div>
          <div className={styles.votes}>
            <IntentLink className={styles.row} href="/polls" data-testid="home-polls-cta">
              <ModeIcon name="swords" />
              <div><h4>{battles("tab")}</h4><p>{t("battlePrompt", { count: BATTLES.length })}</p></div>
              <ModeIcon name="arr" />
            </IntentLink>
            <IntentLink className={styles.row} href={`/polls#${POLL_LIST[0].id}`} data-testid="home-league-polls-cta">
              <ModeIcon name="bars" />
              <div><h4>{battles("league")}</h4><p>{t("leaguePrompt")}</p></div>
              <ModeIcon name="arr" />
            </IntentLink>
          </div>
        </article>
      </div>
    </section>
  );
}

const icons = {
  arr: <><path d="M3 12h17m-7-7 7 7-7 7"/></>,
  swords: <><path d="M3 3l4.4.8L19 15.5l-3.5 3.4L3.9 7.3Z M14 21l7-7m-3.8 3.8 4 4 M14 7l3-3 4-.8-.8 4-3 3 M9.5 15l-3.8 3.8L3 16m0-2 7 7m-3.5-3.5-4 4"/></>,
  bars: <><path d="M3 20h18M5 16v-5m7 5V4m7 12V8" strokeWidth="2.6"/></>,
  globe: <><circle cx="12" cy="12" r="9.7"/><ellipse cx="12" cy="12" rx="4.5" ry="9.7"/><path d="M2.3 12h19.4"/></>,
  shirt: <><path d="m8 3-6 3 2 5 3-1.5V21h10V9.5l3 1.5 2-5-6-3a4.2 4.2 0 0 1-8 0Z"/></>,
  trophy: <><path d="M6.5 3h11v6.5c0 3.5-2.5 6-5.5 6s-5.5-2.5-5.5-6zM6 5H2v1q0 6 5 6m11-7h4v1q0 6-5 6m-5 4v5m-5 0h10"/></>,
  quiz: <><circle cx="12" cy="12" r="10"/><path d="M9 9a3.1 3.1 0 1 1 4.5 2.7q-1.5.8-1.5 2.3m0 3v.1"/></>,
};

function ModeIcon({ name }: { name: keyof typeof icons }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={styles.icon}>{icons[name]}</svg>;
}
