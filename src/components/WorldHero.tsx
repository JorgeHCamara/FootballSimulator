import { getTranslations } from "next-intl/server";
import { HOW_STEPS, worldFacts } from "../lib/worldHero.ts";
import { Icon } from "./Icon.tsx";


/*
 * My World's hero, in the home page's style (.site-hero in globals.css), short so the set-up starts on the first
 * screen: a pill badge, the page's one H1, the intro, a facts line counted from the config (so it never names a
 * league), and the four steps in a few words each (desktop). The steps' full sentences are in a collapsed "How it
 * works" (in the HTML for search engines and readers). All server-rendered. Once a world is being played the hero
 * goes, all but its H1, kept for screen readers (WorldPlayingFlag, `.world-hero` in globals.css).
 */
export async function WorldHero() {
  const t = await getTranslations("World");
  const facts = worldFacts();
  return (
    <section className="site-hero world-hero relative -mx-4 -mt-6 overflow-hidden text-white sm:mx-0 sm:mt-0 sm:rounded-3xl sm:ring-1 sm:ring-white/10" data-testid="world-hero">
      <div className="relative px-5 pt-6 pb-5 sm:px-8 sm:py-7 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-8">
        <div className="min-w-0">
          <p className="world-hero-extra inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-300" data-testid="world-hero-badge">
            <Icon name="globe" size={14} className="shrink-0" />
            {t("hero.badge")}
          </p>
          <h1 className="site-hero-title mt-2.5 text-[30px]! font-extrabold tracking-tight text-pretty text-white lg:text-[40px]!">{t("title")}</h1>
          <p className="world-hero-extra mt-1.5 max-w-[40rem] text-[14.5px] leading-normal text-zinc-300 text-pretty sm:text-base sm:leading-relaxed" data-testid="world-hero-intro">
            {t("intro")}
          </p>
          {/* The facts, and "How it works" after them on the same line where it fits (open, its steps take the full width). */}
          <div className="world-hero-extra mt-2.5 flex flex-wrap items-end gap-x-4 gap-y-1">
          {/* Two groups, each on its own line on phones; a dot stays with the item before it, so none ever starts a line. */}
          <p className="grid gap-y-1 text-xs text-zinc-400 sm:flex sm:flex-wrap sm:gap-x-1.5" data-testid="world-hero-facts">
            <span className="flex flex-wrap gap-x-1.5 gap-y-1 min-[360px]:flex-nowrap">
              <span className="whitespace-nowrap">
                {t("hero.countries", { count: facts.countries })}
                <span aria-hidden> ·</span>
              </span>
              <span className="whitespace-nowrap">
                {t("hero.leagues", { count: facts.leagues })}
                <span aria-hidden> ·</span>
              </span>
              <span className="whitespace-nowrap">
                {t("hero.cups", { count: facts.cups })}
                <span className="hidden sm:inline" aria-hidden>
                  {" "}
                  ·
                </span>
              </span>
            </span>
            <span className="flex gap-x-1.5 whitespace-nowrap">
              <span>
                {t("hero.saved")}
                <span aria-hidden> ·</span>
              </span>
              <span>{t("hero.noSignup")}</span>
            </span>
          </p>
          {/* The steps in full: collapsed, a click away (the words stay in the page). */}
          <details className="group text-sm open:basis-full" data-testid="world-hero-how">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-semibold text-emerald-300 hover:text-emerald-200 [&::-webkit-details-marker]:hidden">
              {t("how.title")}
              <Icon name="chevron-down" size={14} className="shrink-0 transition group-open:rotate-180" />
            </summary>
            <h2 className="sr-only">{t("how.title")}</h2>
            <ol className="mt-3 max-w-[40rem] space-y-2.5">
              {HOW_STEPS.map((step, i) => (
                <li key={step.key} className="flex items-start gap-3" data-testid="world-hero-step">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-300" aria-hidden>
                    <Icon name={step.icon} size={16} />
                  </span>
                  <span className="min-w-0 leading-relaxed text-zinc-300">
                    <span className="mr-1.5 text-xs font-bold tabular-nums text-zinc-500">{i + 1}</span>
                    {t(`how.${step.key}`)}
                  </span>
                </li>
              ))}
            </ol>
          </details>
          </div>
        </div>
        {/* The four steps at a glance (tablets and desktops): two by two, so the words beside them keep their width. */}
        <ol className="world-hero-extra mt-5 hidden gap-2 sm:grid sm:grid-cols-2 lg:mt-0 lg:grid-cols-[repeat(2,10.5rem)]" aria-label={t("how.title")} data-testid="world-hero-strip">
          {HOW_STEPS.map((step, i) => (
            <li key={step.key} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[12.5px] leading-snug text-zinc-200" data-testid="world-hero-strip-step">
              <Icon name={step.icon} size={16} className="shrink-0 text-emerald-300" />
              <span className="min-w-0">
                <span className="mr-1 font-bold tabular-nums text-zinc-500">{i + 1}</span>
                {t(`how.short.${step.key}`)}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
