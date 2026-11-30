"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { FlagCode } from "../config/leagues.ts";
import { cardSearchText, matchesQuery } from "../lib/competitionSearch.ts";
import { COMPETITIONS_ANCHOR, FILTER_INPUT_ID } from "../lib/homeAnchors.ts";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";

/** A competition card: [slug, name, flag, its line ("20 teams", a cup's country), what people also call it]. */
export type CompetitionCard = readonly [slug: string, name: string, flag: FlagCode, sub: string, aka: string];

/** A region's cards shown before "Show the other N": twelve on desktop, six on phones. */
const DESKTOP_CARDS = 12;
const PHONE_CARDS = 6;

/** How far below the screen the section starts drawing its cards. */
const DRAW_AHEAD = "900px";

export interface RegionData {
  key: string;
  label: string;
  count: number;
  cards: readonly CompetitionCard[];
}

/**
 * The home page's competitions, every one a link to its simulator. The cards
 * come as a compact list and are drawn once the section is near the screen
 * (it's far down the page; every competition is also linked from the footer's
 * server-rendered list), so the page's HTML doesn't carry forty-nine cards.
 * Phones: a <details> per region, Europe open, a region's first six and "Show
 * the other N". From md: the regions as tabs, a region's first twelve and
 * "Show the other N". The filter (a competition's name, what people also call
 * it, its simulator's name) shows every match across the regions; the
 * header's search and "/" focus it.
 */
export function CompetitionBrowser({ regions, sprite, labels }: { regions: RegionData[]; sprite: string; labels: { regions: string; filter: string; none: string; showOthers: string } }) {
  const [selected, setSelected] = useState(0);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [near, setNear] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const details = useRef<(HTMLDetailsElement | null)[]>([]);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  /** Which regions were open on phones before a filter opened them all. */
  const openBefore = useRef<boolean[] | null>(null);

  // Arrived from the header's search on another page (…#competitions): the filter takes the focus.
  useEffect(() => {
    if (window.location.hash === `#${COMPETITIONS_ANCHOR}`) document.getElementById(FILTER_INPUT_ID)?.focus({ preventScroll: true });
  }, []);

  // Draw the cards once the section comes near the screen.
  useEffect(() => {
    const el = root.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") return setNear(true);
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: `${DRAW_AHEAD} 0px` });
    observer.observe(el);
    return () => observer.disconnect();
  }, [near]);

  const search = useMemo(() => regions.map((r) => r.cards.map(([, name, , , aka]) => cardSearchText(name, aka))), [regions]);
  const filtering = query.trim().length > 0;
  const hits = filtering ? search.map((texts) => texts.map((text) => matchesQuery(text, query))) : null;
  const matches = hits ? hits.flat().filter(Boolean).length : null;
  const draw = near || filtering;

  // While filtering, every region is open (phones); afterwards, as it was.
  useEffect(() => {
    if (filtering) {
      openBefore.current ??= details.current.map((d) => Boolean(d?.open));
      for (const d of details.current) if (d) d.open = true;
    } else if (openBefore.current) {
      details.current.forEach((d, i) => d && (d.open = openBefore.current![i]!));
      openBefore.current = null;
    }
  }, [filtering]);

  const select = (index: number) => {
    setSelected(index);
    const d = details.current[index];
    if (d) d.open = true;
  };
  const onTabKey = (event: KeyboardEvent) => {
    const last = regions.length - 1;
    const next = { ArrowRight: selected === last ? 0 : selected + 1, ArrowLeft: selected === 0 ? last : selected - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div ref={root} className="comp-browser" data-filtering={filtering ? "" : undefined}>
      <div className="mb-3.5 flex flex-wrap items-center gap-1.5">
        <div role="tablist" aria-label={labels.regions} className="hidden flex-wrap gap-1.5 md:flex" onKeyDown={onTabKey}>
          {regions.map((r, i) => (
            <button
              key={r.key}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`region-tab-${r.key}`}
              aria-selected={i === selected}
              aria-controls={`region-${r.key}`}
              tabIndex={i === selected ? 0 : -1}
              onClick={() => select(i)}
              className={i === selected ? "region-tab region-tab-on" : "region-tab"}
              data-testid="region-tab"
            >
              {r.label} · {r.count}
            </button>
          ))}
        </div>
        <label className="flex h-10 w-full items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 text-sm text-slate-600 focus-within:border-pitch-500 focus-within:ring-2 focus-within:ring-pitch-500/30 md:ml-auto md:w-72 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400">
          <Icon name="search" size={18} className="shrink-0" />
          <span className="sr-only">{labels.filter}</span>
          <input
            id={FILTER_INPUT_ID}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={labels.filter}
            autoComplete="off"
            className="h-full min-w-0 flex-1 bg-transparent text-slate-900 outline-none placeholder:text-slate-500 dark:text-white dark:placeholder:text-zinc-500"
            data-testid="competition-filter"
          />
        </label>
      </div>
      <p className="sr-only" aria-live="polite">
        {matches !== null ? `${matches}` : ""}
      </p>
      {matches === 0 && <p className="rounded-[14px] border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-zinc-700 dark:text-zinc-400">{labels.none.replace("{query}", query.trim())}</p>}
      <div className="space-y-2 md:space-y-0">
        {regions.map((r, ri) => (
          <details
            key={r.key}
            ref={(el) => {
              details.current[ri] = el;
            }}
            id={`region-${r.key}`}
            open={ri === 0}
            className="comp-region group rounded-[14px] border border-slate-200 bg-white md:rounded-none md:border-0 md:bg-transparent dark:border-zinc-800 dark:bg-zinc-900 md:dark:bg-transparent"
            data-selected={ri === selected ? "" : undefined}
            data-expanded={expanded[r.key] ? "" : undefined}
            data-testid="region"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold text-slate-900 md:hidden dark:text-white [&::-webkit-details-marker]:hidden">
              <span>
                {r.label} <span className="font-medium text-slate-600 dark:text-zinc-400">· {r.count}</span>
              </span>
              <Icon name="chevron-down" size={18} className="shrink-0 text-slate-500 transition group-open:rotate-180" />
            </summary>
            <div className="px-2.5 pb-2.5 md:p-0" role="tabpanel" aria-labelledby={`region-tab-${r.key}`}>
              {/* Until drawn, the grid keeps its first rows' height (nothing moves when the cards arrive). */}
              <ul className={draw ? "comp-grid" : "comp-grid comp-grid-pending"}>
                {draw &&
                  r.cards.map(([slug, name, flag, sub], i) => (
                    <li key={slug} className={`${i >= PHONE_CARDS ? "comp-extra-phone" : ""}${i >= DESKTOP_CARDS ? " comp-extra" : ""}` || undefined} data-hide={hits && !hits[ri]![i] ? "" : undefined}>
                      <IntentLink href={`/${slug}`} className="comp-card" data-testid="competition-card">
                        <svg viewBox="0 0 30 20" width={26} height={18} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" className="sflag">
                          <use href={`${sprite}#${flag}`} />
                        </svg>
                        <span>
                          <b>{name}</b>
                          <small>{sub}</small>
                        </span>
                      </IntentLink>
                    </li>
                  ))}
              </ul>
              {!expanded[r.key] &&
                ([
                  [r.cards.length - PHONE_CARDS, "flex md:hidden"],
                  [r.cards.length - DESKTOP_CARDS, "hidden md:flex"],
                ] as const).map(
                  ([count, shown]) =>
                    count > 0 && (
                      <button key={shown} type="button" onClick={() => setExpanded((e) => ({ ...e, [r.key]: true }))} className={`comp-more ${shown}`} data-testid="region-more">
                        {labels.showOthers.replace("{count}", String(count))}
                      </button>
                    ),
                )}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
