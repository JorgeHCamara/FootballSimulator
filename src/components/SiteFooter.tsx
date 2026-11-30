import { useTranslations } from "next-intl";
import { COMPETITIONS, continentOf, isCupLike, type CompetitionConfig } from "../config/competitions.ts";
import { flagSpriteUrl } from "../lib/flagSprite.tsx";
import { COMPETITIONS_ANCHOR } from "../lib/homeAnchors.ts";
import { MY_WORLD_LISTED } from "../lib/site.ts";
import { BrandMark } from "./BrandMark.tsx";
import { FooterLeagues, type FooterLeague } from "./FooterLeagues.tsx";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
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

const link = "hover:text-white hover:underline";

/**
 * The site's footer, every page: dark, the logo, its line and the disclaimer;
 * columns of the main competitions (by region, then the cups) and the site's
 * own pages; then every competition (FooterLeagues: all of them, every page,
 * for visitors and crawlers alike) and the data credits. On phones the tab
 * bar (MobileTabBar) sits over the page's bottom, and the footer leaves room for it.
 */
export function SiteFooter() {
  const t = useTranslations("Footer");
  const seo = useTranslations("Seo");
  const nav = useTranslations("Nav");
  const home = useTranslations("Home");
  const tc = useTranslations("Continents");
  const column = (key: keyof typeof PICKS, title: string) => {
    const all = COLUMNS[key];
    const picks = PICKS[key].flatMap((code) => all.filter((c) => c.code === code));
    return (
      <div key={key} className="max-md:hidden">
        <h2 className="mb-2.5 text-[13px] font-bold uppercase tracking-[0.06em] text-white">{title}</h2>
        <ul className="space-y-1.5">
          {picks.map((c) => (
            <li key={c.code}>
              <IntentLink href={`/${c.slug}`} className={link}>
                {c.name}
              </IntentLink>
            </li>
          ))}
          {all.length > picks.length && (
            <li>
              <IntentLink href={`/#${COMPETITIONS_ANCHOR}`} className={link}>
                {t("more", { count: all.length - picks.length })}
              </IntentLink>
            </li>
          )}
        </ul>
      </div>
    );
  };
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
            {column("europe", tc("Europe"))}
            {column("americasAsia", t("americasAsia"))}
            {column("cups", nav("cups"))}
            <div className="col-span-2 md:col-span-1">
              <h2 className="mb-2.5 text-[13px] font-bold uppercase tracking-[0.06em] text-white">FootSimu</h2>
              <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 md:grid-cols-1">
                <li>
                  <IntentLink href="/odds" className={link}>
                    {nav("latestOdds")}
                  </IntentLink>
                </li>
                {MY_WORLD_LISTED && (
                  <li>
                    <IntentLink href="/my-world" className={link}>
                      {nav("myWorld")}
                    </IntentLink>
                  </li>
                )}
                <li>
                  <IntentLink href="/quiz" className={link}>
                    {home("quizTitle")}
                  </IntentLink>
                </li>
              </ul>
              <ul className="mt-1.5 grid grid-cols-2 gap-x-6 gap-y-1.5 md:grid-cols-1" data-testid="site-links">
                {(["about", "privacy", "contact"] as const).map((page) => (
                  <li key={page}>
                    <IntentLink href={`/${page}`} className={link}>
                      {t(page)}
                    </IntentLink>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          {/* Every competition, every page: on phones behind its heading (still in the page), from md always open. */}
          <nav aria-label={seo("otherLeagues")} className="mt-8 border-t border-white/10 pt-6">
            <details className="footer-all group">
              <summary className="flex cursor-pointer list-none items-center justify-between text-[13px] font-bold uppercase tracking-[0.06em] text-white [&::-webkit-details-marker]:hidden">
                {t("allCompetitions")}
                <Icon name="chevron-down" size={18} className="transition group-open:rotate-180" />
              </summary>
              <h2 className="mb-3 text-[13px] font-bold uppercase tracking-[0.06em] text-white max-md:hidden">{t("allCompetitions")}</h2>
              <div className="max-md:mt-3">
                <FooterLeagues leagues={COMPETITIONS.map((l): FooterLeague => [l.code, l.slug, l.name, l.flag])} sprite={flagSpriteUrl()} />
              </div>
            </details>
          </nav>
          <p className="mt-6 border-t border-white/10 py-5 text-xs text-[#8fae9f]">
            © {new Date().getFullYear()} FootSimu ·{" "}
            <a href="https://www.football-data.org/" className={link} rel="noopener">
              {t("attribution")}
            </a>{" "}
            ·{" "}
            <a href="https://www.thesportsdb.com/" className={link} rel="noopener">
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
