"use client";

import type { SiteLocale } from "../config/leagues.ts";
import { SITE_CHROME } from "../config/siteChrome.ts";
import { Link } from "../i18n/navigation.ts";
import { BrandMark } from "./BrandMark.tsx";
import { HeaderSearch } from "./HeaderSearch.tsx";
import { LanguageSwitcher } from "./LanguageSwitcher.tsx";
import { LeagueMenu } from "./LeagueMenu.tsx";
import { MobileMenu } from "./MobileMenu.tsx";

const skip = { en: "Skip to content", pt: "Pular para o conteúdo", es: "Saltar al contenido" };

export function SiteHeader({ locale }: { locale: SiteLocale }) {
  return (
    <header className="masthead">
      <a href="#main" className="skip-link">{skip[locale]}</a>
      <div className="masthead-inner">
        <Link href="/" className="wordmark" aria-label={`FootSimu – ${SITE_CHROME[locale].home}`}>
          <BrandMark size={39} />
          <span>FootSimu</span>
        </Link>
        <LeagueMenu />
        <div className="masthead-tools">
          <HeaderSearch variant="field" />
          <HeaderSearch variant="icon" />
          <LanguageSwitcher />
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
