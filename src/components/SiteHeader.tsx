"use client";

import { COMPETITIONS } from "../config/competitions.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { SITE_CHROME } from "../config/siteChrome.ts";
import { Link } from "../i18n/navigation.ts";
import { BrandMark } from "./BrandMark.tsx";
import { HeaderSearch } from "./HeaderSearch.tsx";
import { LanguageSwitcher } from "./LanguageSwitcher.tsx";
import { LeagueMenu } from "./LeagueMenu.tsx";
import { MobileMenu } from "./MobileMenu.tsx";

/*
 * The site's header, every page: white and sticky, 56px on phones and 64px
 * from md up. The logo, the competitions search (the home page's filter; a
 * link to it elsewhere: there is no club search), the nav pills with the
 * Leagues and Cups menus (LeagueMenu, from lg up), the languages, and on
 * phones and tablets the menu button (MobileMenu). Phones also get the tab
 * bar at the bottom (MobileTabBar, from the footer).
 *
 * A client component (#222), as the footer is: its only words are the logo link's name, from SITE_CHROME, so the
 * element tree isn't sent in every page's data as well as its HTML.
 */
export function SiteHeader({ locale }: { locale: SiteLocale }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white text-slate-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="relative mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 md:h-16 md:gap-4">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-lg font-display text-[19px] font-extrabold tracking-[-0.02em] md:text-[21px]" aria-label={`FootSimu – ${SITE_CHROME[locale].home}`}>
          <BrandMark size={34} />
          <span>
            Foot<span className="text-pitch-600 dark:text-pitch-500">Simu</span>
          </span>
        </Link>
        <HeaderSearch count={COMPETITIONS.length} variant="field" />
        <LeagueMenu />
        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          <HeaderSearch count={COMPETITIONS.length} variant="icon" />
          <LanguageSwitcher />
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
