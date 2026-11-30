"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * True once the element is within `margin` of the screen (and from then on):
 * a section far down the home page draws its cards then, so the page's HTML
 * doesn't carry them. True at once where IntersectionObserver is missing.
 */
export function useNear(ref: RefObject<Element | null>, margin = "900px"): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") return setNear(true);
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: `${margin} 0px` });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, margin, near]);
  return near;
}
