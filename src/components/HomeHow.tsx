import { getTranslations } from "next-intl/server";
import { Icon, type IconName } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";

/**
 * "How the simulator works": the three feature cards (the existing copy), a
 * horizontal scroller on phones, three columns from md; and a link to About.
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
        <h2 id="how-title" className="hub-h2 font-display font-extrabold text-slate-900 dark:text-white">
          {t("howTitle")}
        </h2>
        <IntentLink href="/about" className="ml-auto flex items-center gap-1.5 whitespace-nowrap text-sm font-bold text-pitch-600 hover:underline dark:text-green-400">
          {t("aboutLink")}
          <Icon name="arrow-right" size={16} />
        </IntentLink>
      </div>
      <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0">
        {features.map((f) => (
          <li key={f.title} className="w-[78%] shrink-0 snap-start rounded-[14px] border border-slate-200 bg-white p-4 md:w-auto md:p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-[11px] bg-green-100 text-pitch-600 dark:bg-pitch-900/60 dark:text-green-300" aria-hidden>
              <Icon name={f.icon} size={18} />
            </span>
            <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">{f.title}</h3>
            <p className="text-sm text-slate-700 dark:text-zinc-300">{f.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
