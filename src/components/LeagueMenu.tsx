"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { continents, isCup, isCupLike, isFederation, type ContinentGroup, type CountryGroup } from "../config/competitions.ts";
import { Link, usePathname } from "../i18n/navigation.ts";
import { MY_WORLD_LISTED } from "../lib/site.ts";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { QuizLink } from "./QuizLink.tsx";

const CLOSE_DELAY_MS = 150;

/**
 * Continents with their countries: a continental federation (UEFA) first, then
 * the countries alphabetically in the current language.
 */
export function useContinentGroups(): ContinentGroup[] {
  const t = useTranslations("Countries");
  const locale = useLocale();
  return useMemo(
    () =>
      continents().map((group) => ({
        ...group,
        countries: [...group.countries].sort((a, b) => Number(isFederation(b)) - Number(isFederation(a)) || t(a.country).localeCompare(t(b.country), locale)),
      })),
    [t, locale],
  );
}


/** One country (or UEFA) and its competitions, as a column of a menu panel. `idPrefix`: its list's id ("menu-gb-eng"). */
export function CountryColumn({ group, onPick, large = false, idPrefix = "menu" }: { group: CountryGroup; onPick: () => void; large?: boolean; idPrefix?: string }) {
  const t = useTranslations("Countries");
  const pathname = usePathname();
  const nav = useTranslations("Nav");
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  const states = group.leagues.filter(l => "estadual" in l && l.estadual);
  const active = states.some(l => pathname === `/${l.slug}` || pathname.startsWith(`/${l.slug}/`));

  const trigger = useRef<HTMLButtonElement>(null);
  const flyout = useRef<HTMLUListElement>(null);

  useLayoutEffect(() => {
    const button = trigger.current;
    const panel = flyout.current;
    if (!expanded || !button || !panel) return;

    // Keep the list inside the menu for focus and pointer handling. The top
    // layer lets it float outside the mobile menu's scrolling container.
    panel.showPopover();
    const place = () => {
      const rect = button.getBoundingClientRect();
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const right = rect.right + width <= window.innerWidth - 8;
      const left = large ? rect.left : right ? rect.right : rect.left - width;
      const top = !large ? rect.top : rect.bottom + height <= window.innerHeight - 8
        ? rect.bottom : rect.top - height;
      panel.style.left = Math.max(8, Math.min(left, window.innerWidth - width - 8)) + "px";
      panel.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + "px";
    };
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !button.contains(event.target) && !panel.contains(event.target)) {
        setExpanded(false);
      }
    };
    place();
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [expanded, large]);

  function competitionLink(league: CountryGroup["leagues"][number]) {
    const current = pathname === `/${league.slug}`;
    return (
      <li key={league.code}>
        <Link
          href={`/${league.slug}`}
          prefetch={"estadual" in league && league.estadual ? false : undefined}
          aria-current={current ? "page" : undefined}
          onClick={onPick}
          className={`block rounded-lg px-2 ${states.includes(league) ? "" : "whitespace-nowrap"} ${large ? "py-2 text-base" : "py-1.5 text-sm"} hover:bg-pitch-50 dark:hover:bg-pitch-900/40 ${current ? "bg-pitch-50 font-semibold text-pitch-700 dark:bg-pitch-900/40 dark:text-pitch-100" : ""}`}
        >
          {league.name}
        </Link>
      </li>
    );
  }

  return (
    <div>
      <p className="flex items-center gap-2 px-2 pb-1 text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-zinc-400">
        <Flag code={group.flag} width={18} />
        {t(group.country)}
      </p>
      <ul id={`${idPrefix}-${group.flag}`}>
        {group.leagues.map((league) => {
          if (!states.includes(league)) return competitionLink(league);
          if (league !== states[0]) return null;
          return (
            <li key="estaduais" onKeyDown={(event) => {
              if (expanded && event.key === "Escape") {
                event.stopPropagation();
                setExpanded(false);
                trigger.current?.focus();
              }
            }}>
              <button
                type="button"
                ref={trigger}
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
                className={`flex w-full items-center justify-between gap-1 rounded-lg px-2 text-left hover:bg-pitch-50 dark:hover:bg-pitch-900/40 ${large ? "py-2 text-base" : "py-1.5 text-sm"} ${active ? "font-semibold text-pitch-700 dark:text-pitch-100" : ""}`}
              >
                {nav("stateChampionships")}
                <Icon name={large ? "chevron-down" : "chevron-right"} size={14} className={`shrink-0 transition ${expanded ? "rotate-180" : ""}`} />
              </button>
              {expanded && (
                <ul
                  ref={flyout}
                  popover="manual"
                  aria-label={nav("stateChampionships")}
                  className="fixed inset-auto m-0 max-h-[calc(100dvh-1rem)] w-60 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 text-slate-900 shadow-xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  {[...states].sort((a, b) => a.name.localeCompare(b.name, locale)).map(competitionLink)}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type Panel = "leagues" | "cups";

/** A nav pill's classes (src/app/identity.css: .nav-pill, short on every page). */
const pill = (active: boolean) => (active ? "nav-pill nav-pill-on" : "nav-pill");

/**
 * The header's nav pills, from lg up: Leagues and Cups open their menus, then
 * the game modes. Leagues: the continents on the left,
 * the chosen one's countries on the right, each with its leagues only; Cups:
 * the continental competitions and every domestic cup (each competition in
 * one menu). A menu opens on mouse hover, or on click/tap/Enter; closes on
 * leaving, Esc, an outside click or choosing a competition. Phones and small
 * tablets use MobileMenu and the tab bar.
 */
export function LeagueMenu() {
  const t = useTranslations("Continents");
  const nav = useTranslations("Nav");
  const tc = useTranslations("Countries");
  const pathname = usePathname();
  const [open, setOpen] = useState<Panel | null>(null);
  const groups = useContinentGroups();
  // The current page's continent, else Europe.
  const current = groups.find((g) => g.countries.some((c) => c.leagues.some((l) => pathname === `/${l.slug}`)))?.continent ?? groups[0]!.continent;
  const [continent, setContinent] = useState(current);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The open panel came from hovering, so a click on its button shouldn't close it. */
  const openedByHover = useRef(false);
  const menuRef = useRef<HTMLUListElement>(null);

  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = setTimeout(() => setOpen(null), CLOSE_DELAY_MS);
  };

  // Close on Esc and on clicks/taps outside the menu.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (menuRef.current?.contains(document.activeElement)) {
        menuRef.current.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
      }
      setOpen(null);
    };
    const onPointer = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  // Close after navigating to a competition; each time Leagues opens, start from the page's continent.
  useEffect(() => setOpen(null), [pathname]);
  useEffect(() => {
    if (open === "leagues") setContinent(current);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const competitionPages = groups.flatMap((g) => g.countries.flatMap((c) => c.leagues));
  const active: Record<Panel, boolean> = {
    leagues: competitionPages.some((l) => !isCupLike(l) && pathname === `/${l.slug}`),
    cups: competitionPages.some((l) => isCupLike(l) && pathname === `/${l.slug}`),
  };

  /** The Cups menu: the federations' competitions (FIFA's first, then each continent's), then each country's cups. */
  const federations = groups.flatMap((g) => g.countries.filter(isFederation)).sort((a, b) => Number(b.flag === "fifa") - Number(a.flag === "fifa"));
  /** The Leagues menu's continents: those with a league ("World" has FIFA's cups only). */
  const leagueGroups = groups.filter((g) => g.countries.some((c) => c.leagues.some((l) => !isCupLike(l))));
  const domestic = groups
    .flatMap((g) => g.countries.filter((c) => !isFederation(c)))
    .flatMap((c) => c.leagues.filter(isCup).map((cup) => ({ cup, country: c })));

  const trigger = (panel: Panel, label: string) => (
    <li
      // Hover only for real mice: a tap also fires pointer-enter, and would otherwise open the menu and then toggle it shut on the click.
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        cancelClose();
        openedByHover.current = open !== panel;
        setOpen(panel);
      }}
      onPointerLeave={(e) => e.pointerType === "mouse" && scheduleClose()}
    >
      <button
        type="button"
        aria-expanded={open === panel}
        aria-controls={`menu-${panel}`}
        onClick={() => {
          setOpen(open === panel && !openedByHover.current ? null : panel);
          openedByHover.current = false;
        }}
        className={pill(open === panel || active[panel])}
        data-testid={`menu-${panel}-button`}
      >
        {label}
        <Icon name="chevron-down" size={14} className={`transition ${open === panel ? "rotate-180" : ""}`} />
      </button>
      {open === panel && (
        <div
          id={`menu-${panel}`}
          data-testid="menu-panel"
          className="absolute inset-x-4 top-full z-40 mt-1 rounded-2xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          onPointerEnter={cancelClose}
        >
          {panel === "leagues" ? (
            <div className="flex gap-4">
              <ul className="w-48 shrink-0 space-y-1 border-r border-slate-200 pr-3 dark:border-zinc-800" aria-label={nav("regions")}>
                {leagueGroups.map((group) => {
                  const shown = group.continent === continent;
                  return (
                    <li key={group.continent}>
                      <button
                        type="button"
                        aria-pressed={shown}
                        onClick={() => setContinent(group.continent)}
                        onPointerEnter={(e) => e.pointerType === "mouse" && setContinent(group.continent)}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-semibold ${shown ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-700 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"}`}
                        data-testid="menu-continent"
                      >
                        {t(group.continent)}
                        <Icon name="chevron-right" size={14} />
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="grid min-w-0 flex-1 grid-cols-4 gap-x-4 gap-y-3" data-continent={continent}>
                {(leagueGroups.find((g) => g.continent === continent) ?? leagueGroups[0]!)
                  .countries.map((country) => ({ ...country, leagues: country.leagues.filter((l) => !isCupLike(l)) }))
                  .filter((country) => country.leagues.length > 0)
                  .map((country) => (
                    <CountryColumn key={country.country} group={country} onPick={() => setOpen(null)} />
                  ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-x-4 gap-y-3">
              {federations.map((group) => (
                <CountryColumn key={group.country} group={group} onPick={() => setOpen(null)} idPrefix="cups" />
              ))}
              <div className="col-span-2">
                <p className="px-2 pb-1 text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-zinc-400">{nav("domesticCups")}</p>
                <ul className="grid grid-cols-2" id="cups-domestic">
                  {domestic.map(({ cup, country }) => (
                    <li key={cup.code}>
                      <Link
                        href={`/${cup.slug}`}
                        aria-current={pathname === `/${cup.slug}` ? "page" : undefined}
                        onClick={() => setOpen(null)}
                        title={tc(country.country)}
                        className="flex items-center gap-2 whitespace-nowrap rounded-lg px-2 py-1.5 text-sm hover:bg-pitch-50 dark:hover:bg-pitch-900/40"
                      >
                        <Flag code={country.flag} width={18} />
                        {cup.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  );

  const link = (href: string, label: string, testId: string, here: boolean) => {
    const Target = href === "/quiz" ? QuizLink : Link;
    return (
      <li>
        <Target href={href} aria-current={here ? "page" : undefined} className={pill(here)} data-testid={testId}>
          {label}
        </Target>
      </li>
    );
  };

  return (
    <nav aria-label={nav("mainNav")} className="main-nav hidden lg:block" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(null); }}>
      <ul ref={menuRef} className="main-nav-list" data-testid="league-menu">
        {link("/", nav("home"), "nav-home", pathname === "/")}
        {trigger("leagues", nav("leagues"))}
        {trigger("cups", nav("cups"))}
        {MY_WORLD_LISTED && link("/my-world", nav("myWorld"), "nav-my-world", pathname === "/my-world")}
        {link("/career", nav("career"), "nav-career", pathname === "/career")}
        {link("/fan-leagues", nav("fanLeagues"), "nav-fan-leagues", pathname === "/fan-leagues" || pathname.startsWith("/fan-leagues/club/"))}
        {link("/quiz", nav("quiz"), "nav-quiz", pathname === "/quiz")}
        {link("/polls", nav("polls"), "nav-polls", pathname === "/polls")}
        {link("/head-to-head", nav("headToHead"), "nav-head-to-head", pathname === "/head-to-head")}
      </ul>
    </nav>
  );
}
