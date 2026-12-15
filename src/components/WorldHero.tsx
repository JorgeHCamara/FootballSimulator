import { getTranslations } from "next-intl/server";
import { HOW_STEPS, worldFacts } from "../lib/worldHero.ts";
import { GameGuide } from "./GameGuide.tsx";
import { Icon } from "./Icon.tsx";


/** Server-rendered introduction, hidden while playing except for its accessible heading. */
export async function WorldHero() {
  const t = await getTranslations("World");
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
      <div className="world-opening">
        <span className="world-hero-extra" data-testid="world-hero-badge"><Icon name="globe" size={15} />{t("hero.badge")}</span>
        <h1>{t("title")}</h1>
        <strong className="world-hero-extra">{t("slogan")}</strong>
        <p className="world-hero-extra" data-testid="world-hero-intro">{t("intro")}</p>
        <div className="world-hero-extra" data-testid="world-hero-facts">
          {factsLine.map((fact, i) => <span key={fact}>{i > 0 && " · "}{fact}</span>)}
        </div>
      </div>
      <GameGuide mode="world" title={t("how.title")} steps={HOW_STEPS.map(({ key }) => ({
        title: t(`how.short.${key}`), text: t(`how.${key}`),
      }))} />
    </section>
  );
}
