"use client";

import { useDeferredValue, useRef, type ComponentProps } from "react";
import { Link } from "../i18n/navigation.ts";

/**
 * An early transition can leave the previous page's canonical and language
 * links alongside the quiz's. Let the browser handle that first click while
 * React is still hydrating. Once the deferred render commits, use the router.
 */
export function QuizLink({ onNavigate, ...props }: ComponentProps<typeof Link>) {
  const anchor = useRef<HTMLAnchorElement>(null);
  const ready = useDeferredValue(true, false);
  return (
    <Link
      {...props}
      ref={anchor}
      onNavigate={ready || onNavigate ? onNavigate : event => {
        if (!anchor.current) return;
        event.preventDefault();
        window.location.assign(anchor.current.href);
      }}
    />
  );
}
