import { getTranslations } from "next-intl/server";
import { Icon, type IconName } from "./Icon.tsx";
import { HomeHowCards } from "./HomeLists.tsx";
import { IntentLink } from "./IntentLink.tsx";

/**
 * "How the simulator works": the three feature cards (the existing copy), a
 * horizontal scroller on phones, three columns from md; and a link to About.
 * The cards are drawn from their texts (src/components/HomeLists.tsx).
 */
export async function HomeHow() {
  const t = await getTranslations("Home");
  const features: { icon: IconName; title: string; body: string }[] = [
    { icon: "pencil-line", title: t("featurePredictTitle"), body: t("featurePredictBody") },
    { icon: "dices", title: t("featureSimulateTitle"), body: t("featureSimulateBody") },
    { icon: "chart-column", title: t("featureChancesTitle"), body: t("featureChancesBody") },
  ];
  return (
    <section aria-labelledby="how-title" data-testid="home-how">
      <div className="mb-4 flex flex-wrap items-end gap-x-3.5 gap-y-1">
        <h2 id="how-title" className="hub-h2 hub-head">
          {t("howTitle")}
        </h2>
        <IntentLink href="/about" className="hub-more">
          {t("aboutLink")}
          <Icon name="arrow-right" size={16} />
        </IntentLink>
      </div>
      <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0">
        <HomeHowCards cards={features.map((f) => [f.icon, f.title, f.body] as const)} />
      </ul>
    </section>
  );
}
