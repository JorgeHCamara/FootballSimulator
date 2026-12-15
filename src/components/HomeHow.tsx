import { getTranslations } from "next-intl/server";
import { SimulatorGuide } from "./HomeGuide.tsx";

export async function HomeHow() {
  const t = await getTranslations("Home");
  return (
    <SimulatorGuide
      title={t("howTitle")}
      about={t("aboutLink")}
      steps={[
        ["pencil-line", t("featurePredictTitle"), t("featurePredictBody")],
        ["dices", t("featureSimulateTitle"), t("featureSimulateBody")],
        ["chart-column", t("featureChancesTitle"), t("featureChancesBody")],
      ]}
      leg={t("demoLeg")}
      hint={t("demoHint")}
      chance={t("demoChance")}
    />
  );
}
