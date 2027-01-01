import { Photo } from "./Photo.tsx";
import { getTranslations } from "next-intl/server";
import { MY_WORLD_LISTED } from "../lib/site.ts";
import { worldFacts } from "../lib/worldHero.ts";
import { homeBattleWeek } from "../lib/homeBattleWeek.ts";
import { HomePolls } from "./HomePolls.tsx";
import { FeaturedRivalries } from "./FeaturedRivalry.tsx";
import styles from "./gameModes.module.css";
import { IntentLink } from "./IntentLink.tsx";

/** Render the covers with the page so the links are usable even before hydration. */
export async function HomeGameModes() {
  const [t, world, nav, battles, polls, initialWeek] = await Promise.all([
    getTranslations("Home"), getTranslations("World"), getTranslations("Nav"), getTranslations("Battles"),
    getTranslations("Polls"), homeBattleWeek(),
  ]);
  const facts = worldFacts();
  const factsLine = [
    world("hero.countries", { count: facts.countries }), world("hero.leagues", { count: facts.leagues }),
    world("hero.cups", { count: facts.cups }), world("hero.saved"), world("hero.noSignup"),
  ];
  const modes = [
    ...(MY_WORLD_LISTED ? [{ href: "/my-world", title: nav("myWorld"), brief: t("worldBrief"), image: "mode-world", icon: "globe", action: t("worldAction"), theme: "world" } as const] : []),
    { href: "/career", title: nav("career"), brief: t("careerBrief"), image: "career-cover", icon: "shirt", action: t("careerAction"), theme: "career" },
    { href: "/fan-leagues", title: nav("fanLeagues"), brief: t("fanLeaguesBrief"), image: "fan-leagues-card", icon: "trophy", action: t("fansAction"), theme: "fans" },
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
              <div className={styles.photo}><Photo name={image} /></div>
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
        <HomePolls title={t("pollMode")} question={t("leaguePrompt")} prediction={polls("united.question")} />
      </div>
      <FeaturedRivalries initialWeek={initialWeek} title={battles("tab")} weekly={battles("weekly")}
        players={battles("players")} clubs={battles("clubs")} />
    </section>
  );
}

const icons = {
  arr: <><path d="M3 12h17m-7-7 7 7-7 7"/></>,
  globe: <><circle cx="12" cy="12" r="9.7"/><ellipse cx="12" cy="12" rx="4.5" ry="9.7"/><path d="M2.3 12h19.4"/></>,
  shirt: <><path d="m8 3-6 3 2 5 3-1.5V21h10V9.5l3 1.5 2-5-6-3a4.2 4.2 0 0 1-8 0Z"/></>,
  trophy: <><path d="M6.5 3h11v6.5c0 3.5-2.5 6-5.5 6s-5.5-2.5-5.5-6zM6 5H2v1q0 6 5 6m11-7h4v1q0 6-5 6m-5 4v5m-5 0h10"/></>,
  quiz: <><circle cx="12" cy="12" r="10"/><path d="M9 9a3.1 3.1 0 1 1 4.5 2.7q-1.5.8-1.5 2.3m0 3v.1"/></>,
};

function ModeIcon({ name }: { name: keyof typeof icons }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={styles.icon}>{icons[name]}</svg>;
}
