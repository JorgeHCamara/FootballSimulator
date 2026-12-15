import { getTranslations } from "next-intl/server";
import { HOW_STEPS, worldFacts } from "../lib/worldHero.ts";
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
      <details className="world-hero-extra group" data-testid="world-hero-how">
        <summary>
          <Icon name="info" size={15} />
          {t("how.title")}
          <Icon name="chevron-down" size={14} className="group-open:rotate-180" />
        </summary>
        <h2 className="sr-only">{t("how.title")}</h2>
        <ol className="mt-3 grid gap-2.5 border-t border-zinc-100 pt-3 sm:grid-cols-2 dark:border-zinc-800">
          {HOW_STEPS.map((step, i) => (
            <li key={step.key} className="rounded-xl border border-zinc-200/70 bg-zinc-50 p-2.5 dark:border-zinc-700/60 dark:bg-zinc-800/50" data-testid="world-hero-step">
              <p className="mb-1 flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-white">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-pitch-600 text-[11px] text-white" aria-hidden>
                  {i + 1}
                </span>
                {t(`how.short.${step.key}`)}
              </p>
              <p className="text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">{t(`how.${step.key}`)}</p>
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
