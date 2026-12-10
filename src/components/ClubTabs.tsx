"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";

/** A club page's sections (issue #254), in tab order: each is a panel's id and its URL hash (#fixtures). */
export const CLUB_TABS = ["overview", "fixtures", "projections", "honours"] as const;
export type ClubTab = (typeof CLUB_TABS)[number];

/** Asks the fixtures tab to show the games against one club (the Honours & League tab's club chips). */
export const VERSUS_EVENT = "club-versus";

const isTab = (id: string): id is ClubTab => (CLUB_TABS as readonly string[]).includes(id);

/**
 * The club page's sticky tabs and their panels. Every panel is rendered on the
 * server, in the HTML: a tab only shows one and hides the others (a short
 * class, `.ctab-off`), and without JavaScript a <noscript> rule on the page
 * shows them all, one under the other. Each tab is a link to its hash
 * (#fixtures), so a section has its own URL; the page opens on the one in its
 * address. Inside the panels, a link to a tab's hash (All 20 places, Full
 * honours) switches to it, and a club chip with data-vs filters the fixtures
 * to that opponent (its own page stays its link, for crawlers and new tabs).
 */
export function ClubTabs({ count, note, children }: { count: number; note: string; children: readonly ReactNode[] }) {
  const t = useTranslations("ClubUi");
  const [active, setActive] = useState<ClubTab>("overview");
  const bar = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLAnchorElement | null)[]>([]);

  // The section in the address, on load and when it changes (back, a link to #honours).
  useEffect(() => {
    const read = () => {
      const id = window.location.hash.slice(1);
      if (isTab(id)) setActive(id);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const open = useCallback((id: ClubTab, focus = false) => {
    setActive(id);
    const { pathname, search } = window.location;
    window.history.replaceState(window.history.state, "", id === "overview" ? pathname + search : `${pathname}${search}#${id}`);
    if (focus) tabs.current[CLUB_TABS.indexOf(id)]?.focus();
    // Scrolled past the tabs: back to the top of the new section, under the header and the tabs.
    const el = bar.current;
    if (el) {
      const top = el.parentElement!.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(el).top) || 0);
      if (window.scrollY > top) window.scrollTo({ top });
    }
  }, []);

  const onKey = (e: KeyboardEvent) => {
    const i = CLUB_TABS.indexOf(active);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: CLUB_TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    open(CLUB_TABS[(to + CLUB_TABS.length) % CLUB_TABS.length]!, true);
  };

  // Links inside the panels: to another tab, or a club chip filtering the fixtures (a plain click only).
  const onClick = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as HTMLElement).closest("a");
    if (!link) return;
    const vs = link.dataset.vs;
    if (vs) {
      e.preventDefault();
      open("fixtures");
      window.dispatchEvent(new CustomEvent(VERSUS_EVENT, { detail: Number(vs) }));
      return;
    }
    const hash = link.getAttribute("href");
    if (hash?.startsWith("#") && isTab(hash.slice(1))) {
      e.preventDefault();
      open(hash.slice(1) as ClubTab);
    }
  };

  return (
    <div onClickCapture={onClick}>
      <div ref={bar} className="ctabs-bar bleed">
        <nav role="tablist" aria-label={t("tabsLabel")} className="ctabs no-scrollbar" onKeyDown={onKey}>
          {CLUB_TABS.map((id, i) => (
            <a
              key={id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              href={`#${id}`}
              id={`tab-${id}`}
              role="tab"
              aria-selected={active === id}
              aria-controls={id}
              tabIndex={active === id ? 0 : -1}
              onClick={(e) => {
                e.preventDefault();
                open(id);
              }}
            >
              {t(`tab.${id}`)}
              {id === "fixtures" && <span className="ml-1 opacity-70">{count}</span>}
            </a>
          ))}
        </nav>
        <p className="hidden text-[11px] text-zinc-500 lg:block">{note}</p>
      </div>
      {CLUB_TABS.map((id, i) => (
        <div key={id} id={id} role="tabpanel" aria-labelledby={`tab-${id}`} tabIndex={-1} className={active === id ? "ctab" : "ctab ctab-off"}>
          {children[i]}
        </div>
      ))}
    </div>
  );
}
