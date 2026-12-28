import { getTranslations } from "next-intl/server";
import { HOW_STEPS, worldFacts } from "../lib/worldHero.ts";
import { GameGuide } from "./GameGuide.tsx";
import { Icon } from "./Icon.tsx";

/** Server-rendered introduction, hidden while playing except for its accessible heading. */
export async function WorldHero() {
  const t = await getTranslations("World");
  const [first, ...rest] = t("title").split(" ");
  const facts = worldFacts();
  const factsLine = [
    t("hero.countries", { count: facts.countries }),
    t("hero.leagues", { count: facts.leagues }),
    t("hero.cups", { count: facts.cups }),
    t("hero.saved"),
    t("hero.noSignup"),
  ];
  return (
    <section className="world-hero" data-testid="world-hero">
      <div className="atlas-intro">
        <span className="world-hero-extra" data-testid="world-hero-badge"><Icon name="globe" size={15} />{t("hero.badge")}</span>
        <h1>{first} <span>{rest.join(" ")}</span></h1>
        <div className="world-hero-extra">
          <p data-testid="world-hero-intro">{t("intro")}</p>
          <p className="world-facts" data-testid="world-hero-facts">
            {factsLine.slice(0, 3).join(" · ")}
            <span className="sr-only"> · {factsLine.slice(3).join(" · ")}</span>
          </p>
        </div>
      </div>
      <GameGuide mode="world" title={t("how.title")} steps={HOW_STEPS.map(({ key }) => ({
        title: t(`how.short.${key}`), text: t(`how.${key}`),
      }))} />
    </section>
  );
}
