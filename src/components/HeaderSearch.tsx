"use client";

import { useTranslations } from "next-intl";
import { useEffect, type MouseEvent } from "react";
import { Link, useRouter } from "../i18n/navigation.ts";
import { COMPETITIONS_ANCHOR, FILTER_INPUT_ID } from "../lib/homeAnchors.ts";
import { Icon } from "./Icon.tsx";


/** Focuses the home page's filter when it's on the page (scrolling to it); false when it isn't. */
export function focusFilter(): boolean {
  const input = document.getElementById(FILTER_INPUT_ID);
  if (!(input instanceof HTMLInputElement)) return false;
  input.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  input.focus({ preventScroll: true });
  return true;
}

/**
 * The header's search: the competitions only (the site has no club search).
 * A field-like link from xl up, a search button below it (from 360px).
 * On the home page it focuses the competitions filter; elsewhere it opens the
 * home page's competitions, whose filter then takes the focus. "/" does the
 * same from anywhere outside a text field.
 */
export function HeaderSearch({ count, variant }: { count: number; variant: "field" | "icon" }) {
  const t = useTranslations("Nav");
  const router = useRouter();
  const href = `/#${COMPETITIONS_ANCHOR}`;

  const onClick = (event: MouseEvent) => {
    if (focusFilter()) event.preventDefault();
  };

  useEffect(() => {
    // One listener: the field's (always on the page, hidden below xl).
    if (variant !== "field") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      event.preventDefault();
      if (!focusFilter()) router.push(href);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [router, href, variant]);

  if (variant === "field")
    return (
      <Link
        href={href}
        onClick={onClick}
        className="hidden h-10 min-w-0 max-w-[26rem] flex-1 items-center gap-2 rounded-full border border-slate-200 bg-slate-100/70 px-3.5 text-sm text-slate-600 transition hover:border-slate-300 hover:bg-white xl:flex dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700"
        data-testid="header-search"
      >
        <Icon name="search" size={18} className="shrink-0" />
        <span className="min-w-0 truncate">{t("search", { count })}</span>
        <kbd className="ml-auto rounded-md border border-slate-300 bg-white px-1.5 font-sans text-[11px] font-medium text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300" aria-hidden>
          /
        </kbd>
      </Link>
    );
  return (
    <Link
        href={href}
        onClick={onClick}
        aria-label={t("searchLabel")}
        className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 min-[360px]:flex xl:hidden dark:text-zinc-300 dark:hover:bg-zinc-800"
        data-testid="header-search-icon"
      >
        <Icon name="search" size={20} />
      </Link>
  );
}
