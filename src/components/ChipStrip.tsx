"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "./Icon.tsx";

/**
 * The scrolling part of the home page's competition chips: the chips
 * themselves are the server's (children); this only knows whether there's more
 * to either side. A soft fade marks a clipped edge on every screen; from md up
 * a chevron button there scrolls by about one visible width (smoothly, unless
 * the visitor asks for reduced motion), hidden when there's nothing more that
 * way. Phones swipe. Arrow keys (and Home, End) move between the chips, which
 * scroll into view as they take the focus; Tab works as everywhere.
 *
 * The first render assumes more to the right (the server's too): the fade and
 * the buttons sit over the strip, so measuring after mount moves nothing.
 */
export function ChipStrip({ children, prev, next }: { children: ReactNode; prev: string; next: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: true });

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    resize?.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      resize?.disconnect();
    };
  }, []);

  const scroll = (direction: 1 | -1) => {
    const el = scroller.current;
    if (!el) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: direction * Math.max(120, el.clientWidth * 0.85), behavior: smooth ? "smooth" : "auto" });
  };

  // Arrow keys from one chip to the next (the focused chip scrolls into view).
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const links = [...(scroller.current?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? [])];
    const at = links.indexOf(event.target as HTMLAnchorElement);
    if (at < 0) return;
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: links.length - 1 }[event.key];
    if (to === undefined || to < 0 || to >= links.length) return;
    event.preventDefault();
    links[to]!.focus();
  };

  return (
    <div className="chip-strip" data-left={edges.left ? "" : undefined} data-right={edges.right ? "" : undefined} data-testid="chip-strip">
      <button type="button" className="chip-arrow chip-arrow-left" aria-label={prev} title={prev} onClick={() => scroll(-1)} data-testid="chips-prev">
        <Icon name="chevron-left" size={18} />
      </button>
      <div ref={scroller} className="chip-scroll no-scrollbar" onKeyDown={onKeyDown}>
        {children}
      </div>
      <button type="button" className="chip-arrow chip-arrow-right" aria-label={next} title={next} onClick={() => scroll(1)} data-testid="chips-next">
        <Icon name="chevron-right" size={18} />
      </button>
    </div>
  );
}
