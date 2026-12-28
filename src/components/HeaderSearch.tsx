"use client";

import { useTranslations } from "next-intl";
import { lazy, Suspense, useEffect, useRef, useState, type MouseEvent } from "react";
import { Link } from "../i18n/navigation.ts";
import { COMPETITIONS_ANCHOR } from "../lib/homeAnchors.ts";
import { Icon } from "./Icon.tsx";

/** The search itself: its own chunk, loaded when the search first opens (with the club index it fetches then). */
const SiteSearchDialog = lazy(() => import("./SiteSearchDialog.tsx"));

/** Sent by either trigger (the field or the icon): the field's instance, always on the page, opens the one dialog. */
const OPEN_EVENT = "footsimu:search";

/** Is the visitor typing somewhere ("/" and Ctrl+K are theirs there)? */
const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/** The header's trigger the visitor can see (the field from xl up, the icon below), for the focus to come back to. */
function visibleTrigger(): HTMLElement | null {
  for (const id of ["header-search", "header-search-icon"]) {
    const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    if (el && el.getClientRects().length) return el;
  }
  return null;
}

/**
 * The header's search: a field-like link from xl up, a search button below it. Both open the site-wide
 * search (src/components/SiteSearchDialog.tsx: leagues, cups, clubs and a few pages), as do "/" and Ctrl+K (⌘K) from
 * anywhere outside a text field. The search's code and its club index load when it first opens: the header carries only
 * these links and the shortcuts' listener. Without JavaScript they're links to the home page's competitions (its
 * filter takes the focus there).
 */
export function HeaderSearch({ variant }: { variant: "field" | "icon" }) {
  const t = useTranslations("Nav");
  const href = `/#${COMPETITIONS_ANCHOR}`;
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    // A new tab or window (Ctrl, ⌘, Shift, the middle button) still gets the competitions.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.dispatchEvent(new CustomEvent<HTMLElement>(OPEN_EVENT, { detail: event.currentTarget }));
  };

  useEffect(() => {
    // One dialog and one listener: the field's (always on the page, hidden below xl).
    if (variant !== "field") return;
    const show = (from: HTMLElement | null) => {
      opener.current = from;
      setOpen(true);
    };
    const onOpen = (event: Event) => show((event as CustomEvent<HTMLElement>).detail);
    const onKey = (event: KeyboardEvent) => {
      const slash = event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey;
      const k = event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
      if ((!slash && !k) || typing(event.target)) return;
      event.preventDefault();
      show(null);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_EVENT, onOpen);
      document.removeEventListener("keydown", onKey);
    };
  }, [variant]);

  /** Closed: the focus back on the trigger (unless a result was chosen: the next page takes it). */
  const close = (restore: boolean) => {
    setOpen(false);
    if (!restore) return;
    const from = opener.current;
    (from?.isConnected && from.getClientRects().length ? from : visibleTrigger())?.focus();
  };

  const dialog = open && (
    <Suspense fallback={null}>
      <SiteSearchDialog onClose={close} />
    </Suspense>
  );

  if (variant === "field")
    return (
      <>
        <Link href={href} onClick={onClick} aria-haspopup="dialog" aria-label={t("searchLabel")} className="search-field hidden xl:flex" data-testid="header-search">
          <Icon name="search" size={18} className="shrink-0" />
          <span className="min-w-0 truncate">{t("searchShort")}</span>
          <kbd className="ml-auto rounded-md border border-slate-300 bg-white px-1.5 text-[11px] font-medium dark:border-zinc-700 dark:bg-zinc-800" aria-hidden>
            /
          </kbd>
        </Link>
        {dialog}
      </>
    );
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-haspopup="dialog"
      aria-label={t("searchLabel")}
      className="search-icon flex xl:hidden"
      data-testid="header-search-icon"
    >
      <Icon name="search" size={20} />
    </Link>
  );
}
