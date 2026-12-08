"use client";

import { useId, useState, type ReactNode } from "react";

/**
 * A page's intro, two lines on phones with a More/Less toggle, in full from
 * tablets up (no toggle). The whole text is always in the HTML: only CSS
 * clamps it.
 */
export function ClampedIntro({ children, more, less, testId }: { children: ReactNode; more: string; less: string; testId?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="max-w-3xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400" {...(testId ? { "data-testid": testId } : {})}>
      <p id={id} className={open ? "" : "max-sm:line-clamp-2"}>
        {children}
      </p>
      <button type="button" className="font-semibold text-pitch-700 underline-offset-2 hover:underline sm:hidden dark:text-pitch-100" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        {open ? less : more}
      </button>
    </div>
  );
}
