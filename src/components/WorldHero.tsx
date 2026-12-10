import { getTranslations } from "next-intl/server";
import { HOW_STEPS, worldFacts } from "../lib/worldHero.ts";
import { Icon } from "./Icon.tsx";


/*
 * My World's hero, a white strip as in the approved mockup, short so the set-up starts on the first screen: a globe
 * tile, the "Game mode" pill, the page's one H1 and a facts line counted from the config (so it never names a league),
 * the intro, and "How it works" on the right, a drawer of the four steps (titles and full sentences, in the HTML for
 * search engines and readers). All server-rendered, no script. Once a world is being played the hero goes, all but its
 * H1, kept for screen readers (WorldPlayingFlag, `.world-hero` in globals.css).
 */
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
    <section className="world-hero lp-card relative px-4 py-3.5" data-testid="world-hero">
      <div className="flex items-start gap-3 lg:pr-44">
        <span className="world-hero-extra flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pitch-600 text-white shadow-sm" aria-hidden>
          <Icon name="globe" size={20} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="world-hero-extra rounded-full border border-pitch-500/30 bg-pitch-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-pitch-700 dark:border-pitch-700 dark:bg-pitch-900/50 dark:text-pitch-100" data-testid="world-hero-badge">
              {t("hero.badge")}
            </p>
            <h1 className="text-lg font-extrabold tracking-tight text-zinc-900 sm:text-xl dark:text-white">{t("title")}</h1>
            {/* Each fact keeps its dot, so none ever starts a line. */}
            <p className="world-hero-extra flex flex-wrap gap-x-1 text-xs text-zinc-500 dark:text-zinc-400" data-testid="world-hero-facts">
              {factsLine.map((fact) => (
                <span key={fact} className="whitespace-nowrap">
                  <span aria-hidden>· </span>
                  {fact}
                </span>
              ))}
            </p>
          </div>
          <p className="world-hero-extra mt-0.5 max-w-3xl text-xs leading-relaxed text-zinc-600 text-pretty dark:text-zinc-400" data-testid="world-hero-intro">
            {t("intro")}
          </p>
        </div>
      </div>
      {/* The four steps in a drawer: its button on the right of the strip on a desktop, under the intro on phones. */}
      <details className="world-hero-extra group mt-3 lg:mt-0" data-testid="world-hero-how">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 lg:absolute lg:right-4 lg:top-3.5 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-200 dark:hover:bg-zinc-800 [&::-webkit-details-marker]:hidden">
          <Icon name="info" size={14} className="shrink-0 text-pitch-600 dark:text-pitch-500" />
          {t("how.title")}
          <Icon name="chevron-down" size={14} className="shrink-0 transition group-open:rotate-180" />
        </summary>
        <h2 className="sr-only">{t("how.title")}</h2>
        <ol className="mt-3 grid gap-2.5 border-t border-zinc-100 pt-3 sm:grid-cols-2 lg:grid-cols-4 dark:border-zinc-800">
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
