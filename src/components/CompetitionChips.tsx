import { getTranslations } from "next-intl/server";
import { COMPETITIONS } from "../config/competitions.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { COMPETITIONS_ANCHOR } from "../lib/homeAnchors.ts";
import { chipCompetitions } from "../lib/homeHub.ts";
import { ChipList } from "./CompactLists.tsx";
import { flagSpriteUrl } from "../lib/flagSprite.tsx";

/**
 * The home page's row of competition chips, right under the header (a white
 * band the window's width): the most followed competitions, then a dark pill
 * to all of them. Scrolls sideways on narrow screens, without a scrollbar.
 */
export async function CompetitionChips({ locale }: { locale: SiteLocale }) {
  const t = await getTranslations("Home");
  return (
    <nav aria-label={t("chipsLabel")} className="full-bleed full-bleed-line -mt-6 bg-white [--bleed:#fff] [--line:var(--color-slate-200)] dark:bg-zinc-950 dark:[--bleed:var(--color-zinc-950)] dark:[--line:var(--color-zinc-800)]">
      <ChipList chips={chipCompetitions(locale).map((c) => [c.slug, c.name, c.flag] as const)} sprite={flagSpriteUrl()} all={{ href: `#${COMPETITIONS_ANCHOR}`, label: t("compsTitle", { count: COMPETITIONS.length }) }} />
    </nav>
  );
}
