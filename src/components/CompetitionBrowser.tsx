"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { FlagCode } from "../config/leagues.ts";
import { COMPETITIONS_ANCHOR, FILTER_INPUT_ID } from "../lib/homeAnchors.ts";
import { cardSearch, matchesQuery } from "../lib/competitionSearch.ts";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";

/** A competition card: [slug, name, flag, its line ("20 teams", a cup's country), its simulator's name, the other words the filter matches (searchExtra)]. */
export type CompetitionCard = readonly [slug: string, name: string, flag: FlagCode, sub: string, title: string, extra: string];

/** A region's cards shown before "Show the other N": twelve on desktop, six on phones. */
const DESKTOP_CARDS = 12;
const PHONE_CARDS = 6;

export interface RegionData {
  key: string;
  label: string;
  cards: readonly CompetitionCard[];
}

function FlagMark({ sprite, flag }: { sprite: string; flag: FlagCode }) {
  return <svg viewBox="0 0 30 20" preserveAspectRatio="xMidYMid slice" width={27} height={18} aria-hidden="true" className="sflag">
    <use href={`${sprite}#${flag}`} />
  </svg>;
}

/** Keep the links below the fold client-rendered. Search spans all regions. */
export function CompetitionBrowser({ regions, sprite, names, labels }: { names: Record<string, string>; regions: RegionData[]; sprite: string; labels: { regions: string; filter: string; none: string; showOthers: string } }) {
  const [selected, setSelected] = useState(0);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");

  // The regions and cards: drawn after the page has loaded (see above).
  const [drawn, setDrawn] = useState(false);
  useEffect(() => setDrawn(true), []);

  const details = useRef<(HTMLDetailsElement | null)[]>([]);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  /** Which regions were open on phones before a filter opened them all. */
  const openBefore = useRef<boolean[] | null>(null);

  // Arrived from the header's search on another page (…#competitions): the filter takes the focus.
  useEffect(() => {
    if (window.location.hash === `#${COMPETITIONS_ANCHOR}`) document.getElementById(FILTER_INPUT_ID)?.focus({ preventScroll: true });
  }, []);

  const filtering = !!query.trim();
  const results = regions.map(r => filtering ? r.cards.filter(([, name, flag, , title, extra]) =>
    matchesQuery(cardSearch(name, title, extra + " " + names[flag] + " " + r.label), query)) : r.cards);
  const matches = filtering ? results.reduce((sum, cards) => sum + cards.length, 0) : null;
  useEffect(() => {
    if (filtering) {
      openBefore.current ??= details.current.map(d => !!d?.open);
      for (const d of details.current) if (d) d.open = true;
    } else if (openBefore.current) {
      details.current.forEach((d, i) => { if (d) d.open = !!openBefore.current?.[i]; });
      openBefore.current = null;
    }
  }, [filtering, drawn]);

  const regionLabel = (region: RegionData, count: number) => (
    <>
      <span className="atlas-marks">
        {region.key === "cups" ? <Icon name="trophy" size={22} /> :
          [...new Set(region.cards.map(c => c[2]))].slice(0,3).map(flag => <FlagMark key={flag} sprite={sprite} flag={flag} />)}
      </span>
      {region.label}<small>{count}</small>
    </>
  );
  const select = (index: number) => {
    setQuery("");
    setSelected(index);
    const d = details.current[index];
    if (d) d.open = true;
    if (openBefore.current) openBefore.current[index] = true;
  };
  // Closing the selected region on a phone must not leave its desktop tab blank.
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const showSelected = () => {
      const region = details.current[selected];
      if (desktop.matches && region) {
        region.open = true;
        if (openBefore.current) openBefore.current[selected] = true;
      }
    };
    desktop.addEventListener("change", showSelected);
    return () => desktop.removeEventListener("change", showSelected);
  }, [selected]);
  const onTabKey = (event: KeyboardEvent) => {
    const last = regions.length - 1;
    const next = { ArrowDown: selected === last ? 0 : selected + 1, ArrowUp: selected === 0 ? last : selected - 1, ArrowRight: selected === last ? 0 : selected + 1, ArrowLeft: selected === 0 ? last : selected - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="comp-browser" data-filtering={matches !== null ? "" : undefined}>
      <div className="atlas-tools">
        <div role="tablist" aria-label={labels.regions} aria-orientation="vertical" className="atlas-nav" onKeyDown={onTabKey}>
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
              className="region-tab"
              data-testid="region-tab"
            >
              {regionLabel(r, results[i]!.length)}
            </button>
          ))}
        </div>
        <label className="atlas-search">
          <Icon name="search" size={18} className="shrink-0" />
          <span className="sr-only">{labels.filter}</span>
          <input
            id={FILTER_INPUT_ID}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={labels.filter}
            autoComplete="off"
            spellCheck={false}
            data-testid="competition-filter"
          />
        </label>
      </div>
      <p className="sr-only" aria-live="polite">
        {matches !== null ? `${matches}` : ""}
      </p>
      {matches === 0 && <p className="atlas-empty">{labels.none.replace("{query}", query.trim())}</p>}
      <div className="atlas-results">
        {drawn &&
          regions.map((r, i) => (
          <details
            key={r.key}
            ref={(el) => {
              details.current[i] = el;
            }}
            id={`region-${r.key}`}
            open={i === 0}
            className="comp-region group" hidden={!results[i]!.length}
            data-selected={i === selected ? "" : undefined}
            data-expanded={expanded[r.key] ? "" : undefined}
            data-testid="region"
          >
            <summary className="atlas-summary">
              {regionLabel(r, results[i]!.length)}
              <Icon name="chevron-down" size={16} className="shrink-0 transition group-open:rotate-180" />
            </summary>
            <div role="tabpanel" aria-labelledby={`region-tab-${r.key}`}>
              {[...new Set(results[i]!.map(c => c[2]))].map(flag => {
                const cards = results[i]!.filter(c => c[2] === flag);
                const first = results[i]!.indexOf(cards[0]!);
                return (
                  <div key={flag} className={`atlas-row ${first >= PHONE_CARDS ? "comp-extra-phone" : ""} ${first >= DESKTOP_CARDS ? "comp-extra" : ""}`}>
                    <h3><FlagMark flag={flag} sprite={sprite} />{names[flag]}</h3>
                    <div>
                      {cards.map((card, offset) => {
                        const [slug, name, , sub, title] = card;
                        return (
                          <IntentLink key={slug} href={`/${slug}`} title={title} className={`comp-card ${first+offset >= PHONE_CARDS ? "comp-extra-phone" : ""} ${first+offset >= DESKTOP_CARDS ? "comp-extra" : ""}`} data-testid="competition-card">
                            {r.key === "cups" && <Icon name="trophy" size={15} />}
                            <span><b>{name}</b>{r.key !== "cups" && <small>{sub}</small>}</span>
                            <Icon name="chevron-right" size={14} />
                          </IntentLink>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {!filtering && !expanded[r.key] &&
                ([
                  [r.cards.length - PHONE_CARDS, "flex md:hidden"],
                  [r.cards.length - DESKTOP_CARDS, "hidden md:flex"],
                ] as const).map(
                  ([count, shown]) =>
                    count > 0 && (
                      <button
                        key={shown}
                        type="button"
                        onClick={() => setExpanded((e) => ({ ...e, [r.key]: true }))}
                        className={`comp-more ${shown}`}
                        data-testid="region-more"
                      >
                        <Icon name="plus" size={16} />{labels.showOthers.replace("{count}", String(count))}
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
