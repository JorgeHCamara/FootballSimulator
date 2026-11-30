"use client";

import { useEffect, useState } from "react";
import type { FlagCode } from "../config/leagues.ts";
import { usePathname } from "../i18n/navigation.ts";
import { IntentLink } from "./IntentLink.tsx";

/** A competition in the footer: [code, slug, name, flag]. */
export type FooterLeague = readonly [string, string, string, FlagCode];

/**
 * The footer's competitions, every page: the same links and flags the footer
 * drew as server components, from a compact list. A server component's output
 * is sent twice, as HTML and again as RSC data, every element with its props;
 * fifty links were about 16 KB of every page's RSC data. As a client component
 * the HTML is the same, and the RSC data carries only the list.
 */
export function FooterLeagues({ leagues, sprite }: { leagues: readonly FooterLeague[]; sprite: string }) {
  // The home page lists every competition itself (CompetitionBrowser, drawn once the page has loaded): there, this
  // list is drawn once the page has loaded too, not written into the page on each of its rebuilds (about 12 KB).
  // Every other page has it in its HTML, as before.
  const home = usePathname() === "/";
  const [drawn, setDrawn] = useState(!home);
  useEffect(() => setDrawn(true), []);
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
      {drawn && leagues.map(([code, slug, name, flag]) => (
        <li key={code}>
          {/* Fifty competitions on every page: prefetched on intent only (src/components/IntentLink.tsx). */}
          <IntentLink href={`/${slug}`} className="footer-league">
            {/* As <Flag code={flag} width={16} /> draws it, from the sprite (src/lib/flagSprite.tsx). */}
            <svg viewBox="0 0 30 20" width={16} height={(16 * 2) / 3} aria-hidden="true" focusable="false" className="flag-16">
              <use href={`${sprite}#${flag}`} />
            </svg>
            {name}
          </IntentLink>
        </li>
      ))}
    </ul>
  );
}
