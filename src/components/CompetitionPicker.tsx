"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { SiteLocale } from "../config/leagues.ts";
import { filterPicker, pickerGroups, type PickerCountry } from "../lib/competitionPicker.ts";
import { foldText } from "../lib/competitionSearch.ts";
import { Icon } from "./Icon.tsx";

import { Flag } from "./Flag.tsx";

function CountryMark({ country }: { country: PickerCountry }) {
  return <Flag code={country.flag} className="sflag" />;
}

const shortcuts = ["premier-league", "la-liga", "bundesliga", "serie-a", "brasileirao", "champions-league"];

export function CompetitionPicker({ value, onPick, leagueLabel }: { leagueLabel?: string; value: string; onPick: (slug: string) => void }) {
  const t = useTranslations("NextUp");
  const countries = useTranslations("Countries");
  const continentName = useTranslations("Continents");
  const locale = useLocale() as SiteLocale;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const [region, setRegion] = useState("");
  const panel = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  const prefix = leagueLabel ? "hero-picker" : "picker";
  const groups = useMemo(() => {
    const all = pickerGroups(locale, c => countries(c));
    if (!leagueLabel) return all;
    return all.map(group => ({...group, countries: group.countries.map(c => ({
      ...c, items: c.items.filter(item => !item.cup),
    })).filter(c => c.items.length)})).filter(group => group.countries.length);
  }, [locale, countries, leagueLabel]);
  const all = useMemo(() => groups.flatMap(g => g.countries.flatMap(country =>
    country.items.map(item => ({ country, item, continent: g.continent })))), [groups]);
  const current = all.find(entry => entry.item.slug === value);
  const sections = useMemo(() => {
    const hits = new Set(filterPicker(groups, query).flatMap(g => g.countries.flatMap(c => c.items)));
    const available = all.filter(e => hits.has(e.item) &&
      (!region || (region === "cups" ? e.item.cup : e.continent === region)));
    const exact = foldText(query.trim());
    const popular = leagueLabel ? [...shortcuts.slice(0, 5), "ligue-1"] : shortcuts;
    const quick = exact ? available.filter(e => foldText(e.item.name) === exact)
      : region ? [] : popular.flatMap(slug => available.filter(e => e.item.slug === slug));
    return [
      { key: "quick", title: exact ? t("pickerLabel") : t("pickerQuick"), entries: quick },
      ...groups.map(g => ({
        key: g.continent, title: continentName(g.continent),
        entries: available.filter(e => e.continent === g.continent && !quick.includes(e)),
      })),
    ].filter(section => section.entries.length);
  }, [all, groups, region, query, t, continentName, leagueLabel]);
  const items = sections.flatMap(section => section.entries.map(e => e.item));
  const countryCount = new Set(sections.flatMap(section => section.entries.filter(e => !e.country.federation).map(e => e.country.country))).size;
  const optionId = (slug: string) => `${id}-${slug}`;

  const close = () => {
    panel.current?.close();
    setOpen(false);
    setRegion("");
    setQuery("");
    trigger.current?.focus({ preventScroll: true });
  };
  const choose = (slug: string) => {
    close();
    if (leagueLabel || slug !== value) onPick(slug);
  };

  const show = () => {
    setActive(Math.max(0, items.findIndex(item => item.slug === value)));
    setOpen(true);
  };
  useEffect(() => {
    if (!open) return;
    panel.current?.showModal();
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
  }, [open]);

  // The active option stays in view.
  const slug = items[active]?.slug;
  useEffect(() => {
    if (!open) return;
    if (slug) document.getElementById(optionId(slug))?.scrollIntoView({ block: "nearest" });
  }, [open, slug, region, query]); // eslint-disable-line react-hooks/exhaustive-deps

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== input.current) return;
    const last = items.length - 1;
    const to = { ArrowDown: active >= last ? 0 : active + 1, ArrowUp: active <= 0 ? last : active - 1, PageDown: Math.min(last, active + 8), PageUp: Math.max(0, active - 8) }[event.key];
    if (to !== undefined) {
      event.preventDefault();
      if (last >= 0) setActive(to);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = items[active];
      if (item) choose(item.slug);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  const listId = `${id}-list`;
  return (
    <div className="cp">
      <span id={`${id}-label`} className="sr-only">
        {leagueLabel ?? t("pickerLabel")}
      </span>
      <button
        ref={trigger}
        type="button"
        className="cp-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        onClick={show}
        onKeyDown={(event) => {
          if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            show();
          }
        }}
        data-testid={`${prefix}-trigger`}
      >
        {current && <CountryMark country={current.country} />}
        <span id={`${id}-value`} className="min-w-0 truncate">
          {current?.item.name ?? value}
        </span>
        <Icon name="chevron-down" size={16} className="shrink-0 text-slate-500 dark:text-zinc-400" />
      </button>
      {open && (
        <dialog ref={panel} className="cp-panel" aria-label={leagueLabel ?? t("pickerTitle")} data-testid={`${prefix}-panel`}
          onCancel={event => { event.preventDefault(); close(); }}
          onClick={event => { if (event.target === panel.current) close(); }}
          onKeyDown={onKeyDown}>
          <div className="cp-body">
            <div className="cp-sheet-head">
              <span>{leagueLabel ?? t("pickerTitle")}</span>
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
                aria-label={leagueLabel ? t("leagueSearch") : t("pickerSearch")}
                placeholder={leagueLabel ? t("leagueSearch") : t("pickerSearch")}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
                autoComplete="off"
                spellCheck={false}
                data-testid={`${prefix}-search`}
              />
            </label>
            <div className="cp-filters">
              {[
                ["", t("pickerAll")] as const,
                ...groups.map(g => [g.continent, continentName(g.continent)] as const),
                ...(leagueLabel ? [] : [["cups", t("pickerCups")] as const]),
              ].map(([key, label]) => (
                <button key={key} type="button" aria-pressed={region === key} onClick={() => {
                  setRegion(key);
                  setActive(0);
                  list.current?.scrollTo(0, 0);
                  if (window.matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
                }}>{label}</button>
              ))}
            </div>
            <div ref={list} id={listId} role="listbox" aria-label={leagueLabel ?? t("pickerLabel")} className="cp-list" data-testid={`${prefix}-list`}>
              {items.length === 0 && <p className="cp-empty">{t("pickerEmpty", { query: query.trim() })}</p>}
              {sections.map(({key, title, entries}) => (
                <div key={key} role="group" aria-label={title}>
                  <p className="cp-continent">{title}</p>
                  {entries.map(({country: c, item}) => {
                    const index = items.indexOf(item);
                    const selected = item.slug === value;
                    return (
                      <div
                        key={item.slug}
                        id={optionId(item.slug)}
                        role="option"
                        aria-selected={selected}
                        className={index === active ? "cp-option cp-active" : "cp-option"}
                        onPointerMove={event => event.pointerType === "mouse" && index !== active && setActive(index)}
                        onClick={() => choose(item.slug)}
                        data-testid={`${prefix}-option`}
                        data-slug={item.slug}
                      >
                        <CountryMark country={c} />
                        <span><b>{item.name}</b><small>{c.label}</small></span>
                        {selected ? <Icon name="check" size={17} /> : item.cup && <Icon name="trophy" size={15} className="cp-trophy" />}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <p className="cp-foot" data-testid={`${prefix}-count`}>
              {t("pickerCount", { competitions: items.length, countries: countryCount })}
            </p>
          </div>
        </dialog>
      )}
    </div>
  );
}
