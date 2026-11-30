import { getTranslations } from "next-intl/server";
import { QUESTIONS_PER_DAY } from "../lib/quiz.ts";
import { MY_WORLD_LISTED } from "../lib/site.ts";
import { COUNTRY_FLAG, WORLD_COUNTRIES } from "../lib/worldCountries.ts";
import { worldFacts } from "../lib/worldHero.ts";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { SpriteFlag } from "./SpriteFlag.tsx";

/**
 * The game modes: My World (while it's listed: MY_WORLD_LISTED), its
 * countries' flags and its facts counted from the config; and the daily quiz.
 * The quiz card doesn't show today's question: reading it would make the home
 * page change every day (it's otherwise kept as long as its leagues' data),
 * so it says what the quiz is and links to it.
 */
export async function HomeGameModes() {
  const [t, world, quiz] = await Promise.all([getTranslations("Home"), getTranslations("World"), getTranslations("Quiz")]);
  const facts = worldFacts();
  const factsLine = [world("hero.countries", { count: facts.countries }), world("hero.leagues", { count: facts.leagues }), world("hero.cups", { count: facts.cups }), world("hero.saved"), world("hero.noSignup")];
  return (
    <section className={`grid gap-4 md:gap-5 ${MY_WORLD_LISTED ? "lg:grid-cols-[1.35fr_1fr]" : ""}`} aria-label={world("hero.badge")}>
      {MY_WORLD_LISTED && (
        <div className="world-card relative overflow-hidden rounded-[18px] p-[22px] text-[#ecfdf5] md:p-7" data-testid="home-my-world">
          <span className="world-card-pitch" aria-hidden />
          <p className="relative inline-flex items-center gap-1.5 rounded-full bg-white/[0.12] px-2.5 py-1 text-xs font-bold uppercase tracking-[0.06em]">
            <Icon name="gamepad-2" size={16} />
            {world("hero.badge")}
          </p>
          <h2 className="relative mb-2 mt-3.5 font-display text-[26px] font-extrabold tracking-[-0.02em] md:text-[32px]">{world("homeTitle")}</h2>
          <p className="relative max-w-[440px] text-green-100">{world("homeBody")}</p>
          <ul className="relative my-[18px] flex flex-wrap gap-2 md:gap-2.5">
            {WORLD_COUNTRIES.map((code) => (
              <li key={code} className="flex flex-col items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.07] px-2.5 py-2 text-xs font-semibold text-emerald-100 md:px-3 md:py-2.5">
                <SpriteFlag code={COUNTRY_FLAG[code]} width={34} height={23} />
                {world(`countries.${code}`)}
              </li>
            ))}
          </ul>
          <IntentLink href="/my-world" className="relative inline-flex h-[52px] items-center gap-2 rounded-xl bg-white px-[22px] text-base font-bold text-pitch-950 transition hover:bg-green-50" data-testid="home-my-world-cta">
            <Icon name="play" size={18} />
            {world("hero.start")}
          </IntentLink>
          <p className="relative mt-3 text-[13px] text-green-300" data-testid="home-my-world-facts">
            {factsLine.join(" · ")}
          </p>
        </div>
      )}
      <div className="rounded-[14px] border border-slate-200 bg-white p-5 md:p-6 dark:border-zinc-800 dark:bg-zinc-900" data-testid="home-quiz">
        <p className="flex justify-between gap-3 text-[12.5px] font-bold uppercase tracking-[0.05em] text-slate-600 dark:text-zinc-400">
          <span>{t("quizTitle")}</span>
          <span>{t("quizQuestions", { count: QUESTIONS_PER_DAY })}</span>
        </p>
        <h2 className="mb-1 mt-2 font-display text-2xl font-extrabold text-slate-900 dark:text-white">{quiz("title")}</h2>
        <span className="my-3.5 flex gap-[5px]" aria-hidden>
          {Array.from({ length: QUESTIONS_PER_DAY }, (_, i) => (
            <i key={i} className={`h-[5px] flex-1 rounded-full ${i === 0 ? "bg-pitch-500" : "bg-slate-200 dark:bg-zinc-700"}`} />
          ))}
        </span>
        <p className="text-[15px] text-slate-700 dark:text-zinc-300">{t("quizBody")}</p>
        <IntentLink href="/quiz" className="mt-4 flex h-12 items-center justify-center gap-2 rounded-xl bg-pitch-600 px-5 text-base font-bold text-white transition hover:bg-pitch-800" data-testid="home-quiz-cta">
          <Icon name="circle-help" size={18} />
          {t("quizCta")}
        </IntentLink>
        <p className="mt-4 flex items-center gap-2 text-[13px] text-slate-700 dark:text-zinc-300">
          <Icon name="calendar-check" size={18} className="shrink-0 text-pitch-600 dark:text-green-400" />
          {quiz("tomorrow")}
        </p>
      </div>
    </section>
  );
}
