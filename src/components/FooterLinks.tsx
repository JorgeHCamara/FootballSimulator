"use client";

import { IntentLink } from "./IntentLink.tsx";

/** A footer column: its heading and its links ([href, label]); `testId` on the list of the site's own pages. */
export type FooterColumn = readonly [title: string | null, links: readonly (readonly [string, string])[], testId?: string];

/**
 * The footer's columns of links, every page: drawn from a compact list, as
 * FooterLeagues draws the competitions (a server component's links are sent
 * twice, as HTML and again as RSC data, each with its props). Prefetched on
 * intent only. A column without a title continues the one before it.
 */
export function FooterLinks({ columns, className }: { columns: readonly FooterColumn[]; className: string }) {
  return (
    <>
      {columns.map(([title, links, testId], i) => (
        <div key={i} className={className}>
          {title && <h2 className="footer-h">{title}</h2>}
          <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 md:grid-cols-1" {...(testId ? { "data-testid": testId } : {})}>
            {links.map(([href, label]) => (
              <li key={href}>
                <IntentLink href={href} className="footer-link">
                  {label}
                </IntentLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}
