import { getTranslations } from "next-intl/server";
import { COMPETITIONS } from "../config/competitions.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { COMPETITIONS_ANCHOR } from "../lib/homeAnchors.ts";
import { chipCompetitions } from "../lib/homeHub.ts";
import { IntentLink } from "./IntentLink.tsx";
import { SpriteFlag } from "./SpriteFlag.tsx";

/**
 * The home page's row of competition chips, right under the header (a white
 * band the window's width): the most followed competitions, then a dark pill
 * to all of them. Scrolls sideways on narrow screens, without a scrollbar.
 */
export async function CompetitionChips({ locale }: { locale: SiteLocale }) {
  const t = await getTranslations("Home");
  return (
    <nav aria-label={t("chipsLabel")} className="full-bleed full-bleed-line -mt-6 bg-white [--bleed:#fff] [--line:var(--color-slate-200)] dark:bg-zinc-950 dark:[--bleed:var(--color-zinc-950)] dark:[--line:var(--color-zinc-800)]">
      <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-3 pt-2.5 md:pb-3" data-testid="home-chips">
        {chipCompetitions(locale).map((c) => (
          <li key={c.code} className="shrink-0">
            <IntentLink href={`/${c.slug}`} className="flex h-8 items-center gap-[7px] whitespace-nowrap rounded-full border border-slate-200 bg-white pl-2 pr-3 text-[13px] font-semibold text-slate-700 transition hover:border-pitch-500 hover:text-pitch-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
              <SpriteFlag code={c.flag} width={20} height={14} />
              {c.name}
            </IntentLink>
          </li>
        ))}
        <li className="shrink-0">
          <a href={`#${COMPETITIONS_ANCHOR}`} className="flex h-8 items-center whitespace-nowrap rounded-full bg-slate-900 px-3 text-[13px] font-semibold text-white hover:bg-slate-700 dark:bg-white dark:text-slate-900">
            {t("compsTitle", { count: COMPETITIONS.length })}
          </a>
        </li>
      </ul>
    </nav>
  );
}
