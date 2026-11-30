"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { SiteLocale } from "../config/leagues.ts";
import { filterPicker, pickerGroups, pickerItems, type PickerCountry } from "../lib/competitionPicker.ts";
import { Icon } from "./Icon.tsx";

/** A country's code tag, or a globe for a federation (UEFA, CONMEBOL). */
function CountryMark({ country }: { country: PickerCountry }) {
  return country.federation ? <Icon name="globe" size={14} className="cp-globe" /> : <span className="cp-tag">{country.tag}</span>;
}

/**
 * "Next up"'s competition picker: every competition of the config
 * (src/lib/competitionPicker.ts), by continent and country as the header's
 * menus list them. Closed: the competition's country tag, its name and a
 * chevron. Open: a list with a search box (the competitions filter's
 * matching), the current one checked, a scrolling area of fixed height and the
 * counts below; on phones a sheet from the bottom over the dimmed page.
 * A combobox and listbox (arrows, Home, End, Enter, Esc); closing puts the
 * focus back on the button.
 */
export function CompetitionPicker({ value, onPick }: { value: string; onPick: (slug: string) => void }) {
  const t = useTranslations("NextUp");
  const countries = useTranslations("Countries");
  const continentName = useTranslations("Continents");
  const locale = useLocale() as SiteLocale;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  const groups = useMemo(() => pickerGroups(locale, (c) => countries(c)), [locale, countries]);
  const shown = useMemo(() => filterPicker(groups, query), [groups, query]);
  const items = useMemo(() => pickerItems(shown), [shown]);
  const current = useMemo(() => {
    for (const g of groups) for (const c of g.countries) for (const i of c.items) if (i.slug === value) return { country: c, item: i };
    return undefined;
  }, [groups, value]);
  const countryCount = shown.reduce((n, g) => n + g.countries.filter((c) => !c.federation).length, 0);
  const optionId = (slug: string) => `${id}-${slug}`;

  const close = (focus = true) => {
    setOpen(false);
    setQuery("");
    if (focus) trigger.current?.focus();
  };
  const choose = (slug: string) => {
    close();
    if (slug !== value) onPick(slug);
  };

  // Opening: the search box takes the focus, the current competition is the active one, in view.
  useEffect(() => {
    if (!open) return;
    input.current?.focus({ preventScroll: true });
    const at = pickerItems(groups).findIndex((i) => i.slug === value);
    setActive(Math.max(0, at));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // A click outside closes it (the sheet's backdrop is outside).
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !trigger.current?.contains(target)) close(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // The active option stays in view.
  useEffect(() => {
    if (!open) return;
    const slug = items[active]?.slug;
    if (slug) document.getElementById(optionId(slug))?.scrollIntoView({ block: "nearest" });
  }, [open, active, items]); // eslint-disable-line react-hooks/exhaustive-deps

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const last = items.length - 1;
    const to = { ArrowDown: active >= last ? 0 : active + 1, ArrowUp: active <= 0 ? last : active - 1, PageDown: Math.min(last, active + 8), PageUp: Math.max(0, active - 8) }[event.key];
    if (to !== undefined) {
      event.preventDefault();
      if (last >= 0) setActive(to);
    } else if ((event.key === "Home" || event.key === "End") && event.target !== input.current) {
      event.preventDefault();
      setActive(event.key === "Home" ? 0 : Math.max(0, last));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = items[active];
      if (item) choose(item.slug);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") {
      close(false);
    }
  };

  const listId = `${id}-list`;
  return (
    <div className="cp">
      <span id={`${id}-label`} className="sr-only">
        {t("pickerLabel")}
      </span>
      <button
        ref={trigger}
        type="button"
        className="cp-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(event) => {
          if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        data-testid="picker-trigger"
      >
        {current && <CountryMark country={current.country} />}
        <span id={`${id}-value`} className="min-w-0 truncate">
          {current?.item.name ?? value}
        </span>
        <Icon name="chevron-down" size={16} className="shrink-0 text-slate-500 dark:text-zinc-400" />
      </button>
      {open && (
        <>
          <div className="cp-backdrop" aria-hidden />
          <div ref={panel} className="cp-panel" role="dialog" aria-modal="false" aria-label={t("pickerTitle")} data-testid="picker-panel" onKeyDown={onKeyDown}>
            <div className="cp-sheet-head">
              <span>{t("pickerTitle")}</span>
              <button type="button" className="cp-close" aria-label={t("pickerClose")} onClick={() => close()}>
                <Icon name="x" size={18} />
              </button>
            </div>
            <label className="cp-search">
              <Icon name="search" size={16} className="shrink-0 text-slate-500 dark:text-zinc-400" />
              <input
                ref={input}
                type="search"
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={items[active] ? optionId(items[active].slug) : undefined}
                aria-label={t("pickerSearch")}
                placeholder={t("pickerSearch")}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
                autoComplete="off"
                spellCheck={false}
                data-testid="picker-search"
              />
            </label>
            <div ref={list} id={listId} role="listbox" aria-label={t("pickerLabel")} className="cp-list" data-testid="picker-list">
              {items.length === 0 && <p className="cp-empty">{t("pickerEmpty", { query: query.trim() })}</p>}
              {shown.map((g) => (
                <div key={g.continent} role="group" aria-labelledby={`${id}-${g.continent}`}>
                  <p id={`${id}-${g.continent}`} className="cp-continent" role="presentation">
                    {continentName(g.continent)}
                  </p>
                  {g.countries.map((c) => (
                    <div key={c.country} role="group" aria-label={c.label}>
                      <p className="cp-country" role="presentation">
                        <CountryMark country={c} />
                        {c.label}
                      </p>
                      {c.items.map((item) => {
                        const index = items.indexOf(item);
                        const selected = item.slug === value;
                        return (
                          <div
                            key={item.slug}
                            id={optionId(item.slug)}
                            role="option"
                            aria-selected={selected}
                            className={index === active ? "cp-option cp-active" : "cp-option"}
                            onPointerMove={() => index !== active && setActive(index)}
                            onClick={() => choose(item.slug)}
                            data-testid="picker-option"
                            data-slug={item.slug}
                          >
                            {item.cup ? <Icon name="trophy" size={14} className="cp-trophy" /> : <span className="cp-trophy" />}
                            <span className="min-w-0 flex-1 truncate">{item.name}</span>
                            {selected && <Icon name="check" size={16} className="shrink-0 text-pitch-600 dark:text-green-400" />}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <p className="cp-foot" data-testid="picker-count">
              {t("pickerCount", { competitions: items.length, countries: countryCount })}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
