import { getTranslations } from "next-intl/server";
import { COMPETITIONS } from "../config/competitions.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { COMPETITIONS_ANCHOR } from "../lib/homeAnchors.ts";
import { chipCompetitions } from "../lib/homeHub.ts";
import { ChipStrip } from "./ChipStrip.tsx";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { SpriteFlag } from "./SpriteFlag.tsx";

/**
 * The home page's row of competition chips, right under the header (a white
 * band the window's width): the most followed competitions, server-rendered,
 * in a strip that scrolls sideways (ChipStrip: fades at a clipped edge, chevron
 * buttons from md up, swipe on phones, arrow keys between chips), and pinned at
 * its right end, always in view, "All competitions": the page's own list of
 * every competition (#competitions), not another page.
 */
export async function CompetitionChips({ locale }: { locale: SiteLocale }) {
  const t = await getTranslations("Home");
  const count = COMPETITIONS.length;
  return (
    <nav aria-label={t("chipsLabel")} className="full-bleed full-bleed-line -mt-6 bg-white [--bleed:#fff] [--line:var(--color-slate-200)] dark:bg-zinc-950 dark:[--bleed:var(--color-zinc-950)] dark:[--line:var(--color-zinc-800)]">
      <div className="flex items-center gap-2 pb-3 pt-2.5">
        <ChipStrip prev={t("chipsPrev")} next={t("chipsNext")}>
          <ul className="flex gap-2" data-testid="home-chips">
            {chipCompetitions(locale).map((c) => (
              <li key={c.code} className="shrink-0">
                <IntentLink href={`/${c.slug}`} className="chip">
                  <SpriteFlag code={c.flag} width={20} height={14} />
                  {c.name}
                </IntentLink>
              </li>
            ))}
          </ul>
        </ChipStrip>
        <a href={`#${COMPETITIONS_ANCHOR}`} className="chip chip-all" aria-label={t("chipsAllLabel", { count })} title={t("chipsAllLabel", { count })} data-testid="chips-all">
          <Icon name="layout-grid" size={16} />
          <span className="sm:hidden">{t("chipsAll")}</span>
          <span className="max-sm:hidden">{t("compsTitle", { count })}</span>
        </a>
      </div>
    </nav>
  );
}
