"use client";

import { COMPETITIONS, continentOf, isCupLike, type CompetitionConfig } from "../config/competitions.ts";
import type { SiteLocale } from "../config/leagues.ts";
import { SITE_CHROME } from "../config/siteChrome.ts";
import { COMPETITIONS_ANCHOR } from "../lib/homeAnchors.ts";
import { MY_WORLD_LISTED } from "../lib/site.ts";
import { BrandMark } from "./BrandMark.tsx";
import { FooterLeagues, type FooterLeague } from "./FooterLeagues.tsx";
import { FooterLinks, type FooterColumn } from "./FooterLinks.tsx";
import { Icon } from "./Icon.tsx";
import { MobileTabBar } from "./MobileTabBar.tsx";

/** The competitions each column names first (the rest are counted, and all of them are listed below the columns). */
const PICKS = {
  europe: ["PL", "PD", "BL1", "SA", "FL1"],
  americasAsia: ["BSA", "ARG", "MX", "MLS", "J1"],
  cups: ["UCL", "UEL", "LIB", "FAC", "CDB"],
} as const;

const inEurope = (c: CompetitionConfig) => !isCupLike(c) && continentOf(c.country) === "Europe";
const COLUMNS = {
  europe: COMPETITIONS.filter(inEurope),
  americasAsia: COMPETITIONS.filter((c) => !isCupLike(c) && !inEurope(c)),
  cups: COMPETITIONS.filter(isCupLike),
};

/**
 * The site's footer, every page: dark, the logo, its line and the disclaimer;
 * columns of the main competitions (by region, then the cups; from md up) and
 * the site's own pages; then every competition (FooterLeagues: all of them,
 * every page, for visitors and crawlers alike; behind its heading on phones)
 * and the data credits. Links are drawn from compact lists (FooterLinks,
 * FooterLeagues): this is on every page. On phones the tab bar
 * (MobileTabBar) sits over the page's bottom, and the footer leaves room for it.
 *
 * A client component (#222) that takes its words from SITE_CHROME (static data bundled with the code, one set per
 * language): drawn as a server component, its element tree and its messages were in every page's HTML and again in
 * its RSC data (5 KB of a match page's 42). Now the page's data carries the language, the year and the flag sprite's
 * address, and the HTML is the same.
 */
export function SiteFooter({ locale, year, sprite }: { locale: SiteLocale; year: number; sprite: string }) {
  const chrome = SITE_CHROME[locale];
  const t = (key: "tagline" | "disclaimer" | "americasAsia" | "allCompetitions" | "about" | "privacy" | "contact" | "attribution" | "crestCredit") => chrome[key];
  const column = (key: keyof typeof PICKS, title: string): FooterColumn => {
    const all = COLUMNS[key];
    const picks = PICKS[key].flatMap((code) => all.filter((c) => c.code === code));
    const links: (readonly [string, string])[] = picks.map((c) => [`/${c.slug}`, c.name]);
    if (all.length > picks.length) links.push([`/#${COMPETITIONS_ANCHOR}`, chrome.more.replace("{count}", String(all.length - picks.length))]);
    return [title, links];
  };
  const sections: (readonly [string, string])[] = [
    ["/career", chrome.career],
    ["/odds", chrome.latestOdds],
    ...(MY_WORLD_LISTED ? [["/my-world", chrome.myWorld] as const] : []),
    ["/polls", chrome.polls],
    ["/quiz", chrome.quizTitle],
  ];
  return (
    <>
      <footer className="tabbar-clearance mt-12 bg-night pt-10 text-[13.5px] text-[#a7c4b5]">
        <div className="mx-auto max-w-6xl px-4">
          <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-[1.3fr_repeat(4,1fr)]">
            <div className="col-span-2 md:col-span-1">
              <p className="flex items-center gap-2.5 font-display text-[21px] font-extrabold tracking-[-0.02em] text-white">
                <BrandMark size={34} />
                FootSimu
              </p>
              <p className="mt-3 max-w-xs">{t("tagline")}</p>
              <p className="mt-2 max-w-xs">{t("disclaimer")}</p>
            </div>
            {/* The main competitions by region (phones: the full list below has them all). */}
            <FooterLinks columns={[column("europe", chrome.europe), column("americasAsia", t("americasAsia")), column("cups", chrome.cups)]} className="max-md:hidden" />
            <div className="col-span-2 space-y-1.5 md:col-span-1">
              <FooterLinks
                className=""
                columns={[
                  ["FootSimu", sections],
                  [null, (["about", "privacy", "contact"] as const).map((page) => [`/${page}`, t(page)] as const), "site-links"],
                ]}
              />
            </div>
          </div>
          {/* Every competition, every page: on phones behind its heading (still in the page), from md always open. */}
          <nav aria-label={chrome.otherLeagues} className="mt-8 border-t border-white/10 pt-6">
            <details className="footer-all group">
              <summary className="footer-h flex cursor-pointer list-none items-center justify-between [&::-webkit-details-marker]:hidden">
                {t("allCompetitions")}
                <Icon name="chevron-down" size={18} className="transition group-open:rotate-180" />
              </summary>
              <h2 className="footer-h mb-3 max-md:hidden">{t("allCompetitions")}</h2>
              <div className="max-md:mt-3">
                <FooterLeagues leagues={COMPETITIONS.map((l): FooterLeague => [l.code, l.slug, l.name, l.flag])} sprite={sprite} />
              </div>
            </details>
          </nav>
          <p className="mt-6 border-t border-white/10 py-5 text-xs text-[#8fae9f]">
            © {year} FootSimu ·{" "}
            <a href="https://www.football-data.org/" className="footer-link" rel="noopener">
              {t("attribution")}
            </a>{" "}
            ·{" "}
            <a href="https://www.thesportsdb.com/" className="footer-link" rel="noopener">
              {t("crestCredit")}
            </a>
          </p>
        </div>
      </footer>
      {/* Phones: the tab bar, beside the footer (not in it), over the bottom of every page. */}
      <MobileTabBar />
    </>
  );
}
