import { getTranslations } from "next-intl/server";
import { MY_WORLD_LISTED } from "../lib/site.ts";
import { worldFacts } from "../lib/worldHero.ts";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";

/** Render the covers with the page so the links are usable even before hydration. */
export async function HomeGameModes() {
  const [t, world, nav] = await Promise.all([
    getTranslations("Home"), getTranslations("World"), getTranslations("Nav"),
  ]);
  const facts = worldFacts();
  const factsLine = [
    world("hero.countries", { count: facts.countries }), world("hero.leagues", { count: facts.leagues }),
    world("hero.cups", { count: facts.cups }), world("hero.saved"), world("hero.noSignup"),
  ];
  const modes = [
    ...(MY_WORLD_LISTED ? [{ href: "/my-world", title: nav("myWorld"), brief: t("worldBrief"), image: "my-world-cover" }] : []),
    { href: "/career", title: nav("career"), brief: t("careerBrief"), image: "career-cover" },
    { href: "/fan-leagues", title: nav("fanLeagues"), brief: t("fanLeaguesBrief"), image: "fan-leagues" },
    { href: "/quiz", title: t("quizTitle"), brief: t("quizBrief"), image: "quiz-cover" },
    { href: "/polls", title: t("pollMode"), brief: t("pollBrief"), image: "poll-gb-eng" },
  ];
  return (
    <section aria-labelledby="home-game-modes-title" data-testid="home-game-modes">
      <h2 id="home-game-modes-title" className="section-title">{t("gameModesTitle")}</h2>
      <div className="mode-grid">
        {modes.map(({ href, title, brief, image }) => {
          const slug = href.slice(1);
          return (
            <article key={slug} className="mode-cover" data-mode={slug} data-testid={`home-${slug}${slug === "polls" ? "-mode" : ""}`}>
              <IntentLink href={href} data-testid={`home-${slug}-cta`} aria-describedby={slug === "my-world" ? "home-my-world-facts" : undefined}>
                <img src={`/${image}.webp`} alt="" loading="lazy" />
                <div>
                  <h3>{title}</h3>
                  <p>{brief}</p>
                </div>
                <span className="mode-arrow"><Icon name="arrow-right" size={21} /></span>
              </IntentLink>
              {slug === "my-world" && <span className="sr-only" id="home-my-world-facts" data-testid="home-my-world-facts">{factsLine.join(" · ")}</span>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
