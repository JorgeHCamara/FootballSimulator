import { getTranslations } from "next-intl/server";
import { QUESTIONS_PER_DAY } from "../lib/quiz.ts";
import { MY_WORLD_LISTED } from "../lib/site.ts";
import { COUNTRY_FLAG, WORLD_COUNTRIES } from "../lib/worldCountries.ts";
import { worldFacts } from "../lib/worldHero.ts";
import { flagSpriteUrl } from "../lib/flagSprite.tsx";
import { HomeGameModesView } from "./HomeGameModesView.tsx";

/**
 * The game modes: Career, My World (while it's listed: MY_WORLD_LISTED), its
 * countries' flags and its facts counted from the config; and the daily quiz.
 * The quiz card doesn't show today's question: reading it would make the home
 * page change every day (it's otherwise kept as long as its leagues' data),
 * so it says what the quiz is and links to it. Its texts go to
 * HomeGameModesView, which draws the cards once the page has loaded.
 */
export async function HomeGameModes() {
  const [t, world, quiz, career] = await Promise.all([getTranslations("Home"), getTranslations("World"), getTranslations("Quiz"), getTranslations("CareerPage")]);
  const facts = worldFacts();
  const factsLine = [world("hero.countries", { count: facts.countries }), world("hero.leagues", { count: facts.leagues }), world("hero.cups", { count: facts.cups }), world("hero.saved"), world("hero.noSignup")];
  return (
    <HomeGameModesView
      label={world("hero.badge")}
      sprite={flagSpriteUrl()}
      world={
        MY_WORLD_LISTED
          ? {
              badge: world("hero.badge"),
              title: world("homeTitle"),
              body: world("homeBody"),
              countries: WORLD_COUNTRIES.map((code) => [code, COUNTRY_FLAG[code], world(`countries.${code}`)] as const),
              start: world("hero.start"),
              facts: factsLine.join(" · "),
            }
          : null
      }
      career={{ title: career("title"), body: t("careerBody"), cta: career("startButton") }}
      quiz={{ label: t("quizTitle"), questions: t("quizQuestions", { count: QUESTIONS_PER_DAY }), count: QUESTIONS_PER_DAY, title: quiz("title"), body: t("quizBody"), cta: t("quizCta"), tomorrow: quiz("tomorrow") }}
    />
  );
}
