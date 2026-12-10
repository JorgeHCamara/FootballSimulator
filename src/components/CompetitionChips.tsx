import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "../config/leagues.ts";
import { flagSpriteUrl } from "../lib/flagSprite.tsx";
import { chipCompetitions } from "../lib/homeHub.ts";
import { ChipStrip } from "./ChipStrip.tsx";
import { HomeChipList } from "./HomeLists.tsx";

/**
 * The home page's row of competition chips, right under the header (a white
 * band the window's width): the most followed competitions, server-rendered
 * from a compact list (HomeChipList, src/components/HomeLists.tsx), in a strip
 * that scrolls sideways (ChipStrip: fades at a clipped edge, chevron buttons
 * from md up, swipe on phones, arrow keys between chips) that takes the row's
 * full width. The page's list of every competition (#competitions) is reached
 * from the header search, the mobile tab bar and the footer (#277: the "All
 * competitions" button at the row's end is gone).
 */
export async function CompetitionChips({ locale }: { locale: SiteLocale }) {
  const t = await getTranslations("Home");
  return (
    <nav aria-label={t("chipsLabel")} className="full-bleed full-bleed-line -mt-6 bg-white [--bleed:#fff] [--line:var(--color-slate-200)] dark:bg-zinc-950 dark:[--bleed:var(--color-zinc-950)] dark:[--line:var(--color-zinc-800)]">
      <div className="flex items-center gap-2 pb-3 pt-2.5">
        <ChipStrip prev={t("chipsPrev")} next={t("chipsNext")}>
          <ul className="flex gap-2" data-testid="home-chips">
            <HomeChipList chips={chipCompetitions(locale).map((c) => [c.slug, c.name, c.flag] as const)} sprite={flagSpriteUrl()} />
          </ul>
        </ChipStrip>
      </div>
    </nav>
  );
}
