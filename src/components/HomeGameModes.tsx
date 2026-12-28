import { getTranslations } from "next-intl/server";
import { QUESTIONS_PER_DAY } from "../lib/quiz.ts";
import { MY_WORLD_LISTED } from "../lib/site.ts";
import { worldFacts } from "../lib/worldHero.ts";
import { HomeGameModesView } from "./HomeGameModesView.tsx";

/** Keep the home page independent of today's quiz and the player's local saves. */
export async function HomeGameModes() {
  const [t, world, career] = await Promise.all([getTranslations("Home"), getTranslations("World"), getTranslations("CareerPage")]);
  const facts = worldFacts();
  const factsLine = [world("hero.countries", { count: facts.countries }), world("hero.leagues", { count: facts.leagues }), world("hero.cups", { count: facts.cups }), world("hero.saved"), world("hero.noSignup")];
  return (
    <HomeGameModesView
      title={t("gameModesTitle")}
      label={world("hero.badge")}
      world={MY_WORLD_LISTED ? { title: world("homeTitle"), body: world("homeBody"), cta: world("hero.start"), facts: factsLine.join(" · ") } : null}
      career={{ title: career("title"), body: t("careerBody"), cta: career("startButton") }}
      quiz={{ title: t("quizTitle"), badge: t("quizQuestions", { count: QUESTIONS_PER_DAY }), body: t("quizBody"), cta: t("quizCta") }}
    />
  );
}
