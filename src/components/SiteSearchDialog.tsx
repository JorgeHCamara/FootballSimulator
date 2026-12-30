"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { SiteLocale } from "../config/leagues.ts";
import { Link, usePathname, useRouter } from "../i18n/navigation.ts";
import { BATTLES, battleName } from "../config/battles.ts";
import { selectPoll } from "./usePollHash.ts";
import { MY_WORLD_LISTED } from "../lib/site.ts";
import { clubItems, competitionItems, defaultItems, pageItem, searchSite, type SearchGroup, type SearchItem } from "../lib/siteSearch.ts";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

/*
 * The site-wide search (opened from the header: src/components/HeaderSearch.tsx). Its own chunk, loaded on the first
 * open; the clubs come from the static index built with the site (src/lib/siteSearchIndex.ts), fetched once then, and
 * everything is matched here in the browser (src/lib/siteSearch.ts): no route, no request per letter typed.
 *
 * A modal dialog with a combobox: the input owns the focus, the arrows move through the results of every group,
 * Enter opens one, Esc closes. Phones and tablets get the whole screen; from xl up, a panel under the header.
 */

let clubs: Promise<SearchItem[]> | undefined;

/** The index's clubs, fetched once a visit (none without an index: a build that didn't write one). */
function loadClubs(): Promise<SearchItem[]> {
  const url = process.env.NEXT_PUBLIC_SEARCH_INDEX;
  if (!url) return Promise.resolve([]);
  clubs ??= fetch(url)
    .then((response) => (response.ok ? response.text() : Promise.reject(new Error(`${response.status}`))))
    .then(clubItems)
    .catch(() => {
      // Tried again on the next open.
      clubs = undefined;
      return [];
    });
  return clubs;
}

const GROUP_LABEL: Record<SearchGroup, "leagues" | "cups" | "searchClubs" | "searchPages"> = {
  leagues: "leagues",
  cups: "cups",
  clubs: "searchClubs",
  pages: "searchPages",
};

const BATTLE_LINK = "/head-to-head#";

export default function SiteSearchDialog({ onClose }: { onClose: (restoreFocus: boolean) => void }) {
  const t = useTranslations("Nav");
  const countries = useTranslations("Countries");
  const locale = useLocale() as SiteLocale;
  const router = useRouter();
  const inBattles = usePathname() === "/head-to-head";
  const id = useId();
  const [query, setQuery] = useState("");
  const [clubList, setClubList] = useState<SearchItem[]>([]);
  const [active, setActive] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    void loadClubs().then((items) => live && setClubList(items));
    return () => {
      live = false;
    };
  }, []);

  // The input takes the focus; the page behind doesn't scroll (the scroll bar's room kept, so nothing moves).
  useEffect(() => {
    input.current?.focus();
    const { style } = document.body;
    const before = { overflow: style.overflow, paddingRight: style.paddingRight };
    const bar = window.innerWidth - document.documentElement.clientWidth;
    style.overflow = "hidden";
    if (bar > 0) style.paddingRight = `${bar}px`;
    return () => {
      style.overflow = before.overflow;
      style.paddingRight = before.paddingRight;
    };
  }, []);

  const items = useMemo(() => {
    const pages = [
      pageItem("/odds", t("oddsNav")),
      ...(MY_WORLD_LISTED ? [pageItem("/my-world", t("myWorld"))] : []),
      pageItem("/career", t("career")),
      pageItem("/fan-leagues", t("fanLeagues")),
      pageItem("/quiz", t("quiz")),
      pageItem("/polls", t("polls")),
      pageItem("/head-to-head", t("headToHead")),
      ...BATTLES.map(battle => ({
        ...pageItem(BATTLE_LINK + battle.id, battle.kind === "players"
          ? `${battleName(battle)} · ${countries(battle.nation)}` : battleName(battle)),
        flag: battle.country, league: t("headToHead"),
      })),
    ];
    return [...competitionItems(locale), ...pages];
  }, [locale, t, countries]);
  const typed = query.trim().length > 0;
  const groups = useMemo(
    () => (typed ? searchSite([...items, ...clubList], query) : [{ group: "leagues" as const, items: defaultItems(locale) }]),
    [typed, items, clubList, query, locale],
  );
  const results = groups.flatMap((g) => g.items);
  const current = Math.min(active, Math.max(results.length - 1, 0));
  const optionId = (i: number) => `${id}-o${i}`;
  const listId = `${id}-list`;

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    document.getElementById(optionId(current))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- optionId only depends on id
  }, [current]);

  const open = (item: SearchItem) => {
    onClose(false);
    if (inBattles && item.href.startsWith(BATTLE_LINK)) {
      selectPoll(item.href.slice(BATTLE_LINK.length));
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    router.push(item.href);
  };

  const onInputKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!results.length) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + results.length) % results.length);
    } else if (event.key === "Enter") {
      const item = results[current];
      if (!item) return;
      event.preventDefault();
      open(item);
    } else if (event.key === "Home" || event.key === "End") {
      // Left to the input (the caret), as a combobox's are.
    }
  };

  // Modal: Esc closes from anywhere in it, Tab stays inside (the input and the close button).
  const onDialogKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose(true);
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = [...(panel.current?.querySelectorAll<HTMLElement>("input, button") ?? [])];
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  let index = -1;
  // On <body>, above everything (the header's own layer would keep it under the phones' tab bar).
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t("searchLabel")} className="fixed inset-0 z-[60]" onKeyDown={onDialogKey} data-testid="site-search">
      <div className="absolute inset-0 hidden bg-slate-950/40 xl:block" aria-hidden onClick={() => onClose(true)} />
      <div ref={panel} className="search-panel">
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 px-3 focus-within:border-pitch-500 md:h-16 xl:h-14 dark:border-zinc-800">
          <Icon name="search" size={20} className="shrink-0 text-slate-500 dark:text-zinc-400" />
          <input
            ref={input}
            type="text"
            inputMode="search"
            enterKeyHint="go"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={results.length ? optionId(current) : undefined}
            aria-label={t("searchLabel")}
            placeholder={t("search")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKey}
            className="h-full min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            data-testid="site-search-input"
          />
          <button
            type="button"
            onClick={() => onClose(true)}
            aria-label={t("searchClose")}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-pitch-500 dark:text-zinc-300 dark:hover:bg-zinc-800"
            data-testid="site-search-close"
          >
            <Icon name="x" size={20} />
          </button>
        </div>
        <div id={listId} role="listbox" aria-label={t("searchLabel")} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3" data-testid="site-search-results">
          {groups.map((g) => (
            <div key={g.group} role="group" aria-labelledby={`${id}-${g.group}`} data-testid={`site-search-group-${g.group}`}>
              <div id={`${id}-${g.group}`} role="presentation" className="px-2 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                {t(GROUP_LABEL[g.group])}
              </div>
              {g.items.map((item) => {
                index++;
                const i = index;
                const selected = i === current;
                const sub = item.league ?? (item.country ? countries(item.country) : undefined);
                return (
                  <Link
                    key={item.key}
                    id={optionId(i)}
                    href={item.href}
                    role="option"
                    aria-selected={selected}
                    tabIndex={-1}
                    onMouseMove={() => i !== current && setActive(i)}
                    onClick={event => {
                      if (inBattles && item.href.startsWith(BATTLE_LINK) && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
                        event.preventDefault();
                        open(item);
                      } else onClose(false);
                    }}
                    className={`search-option ${selected ? "search-option-on" : ""}`}
                    data-testid="site-search-option"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                      {item.team ? <TeamBadge team={item.team} size={24} /> : item.flag ? <Flag code={item.flag} width={22} className="sflag" /> : <Icon name="arrow-right" size={16} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.name}</span>
                      {sub && <span className="block truncate text-xs text-slate-500 dark:text-zinc-400">{sub}</span>}
                    </span>
                  </Link>
                );
              })}
            </div>
          ))}
          {typed && !results.length && (
            <p className="px-2 py-6 text-center text-sm text-slate-500 dark:text-zinc-400" data-testid="site-search-empty">
              {t("searchEmpty", { query: query.trim() })}
            </p>
          )}
        </div>
        <p aria-live="polite" className="sr-only">
          {typed ? t("searchCount", { count: results.length }) : ""}
        </p>
        <p className="hidden shrink-0 border-t border-slate-200 px-4 py-2 text-xs text-slate-500 xl:block dark:border-zinc-800 dark:text-zinc-400">{t("searchKeys")}</p>
      </div>
    </div>,
    document.body,
  );
}
