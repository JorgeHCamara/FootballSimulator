import type { CompetitionConfig } from "../config/competitions.ts";
import type { SiteLocale } from "../config/leagues.ts";

/*
 * The home page's competitions filter (src/components/CompetitionBrowser.tsx):
 * each card carries its search text (worked out on the server), the browser
 * matches what's typed against it. No server code here: it runs in the browser too.
 */

/** Lower case without accents: "Brasileirão" finds "brasileirao". */
export const foldText = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** What the filter matches a competition on: its name and what people also call it (each word once), worked out in the browser from the card's own words. */
export function cardSearchText(name: string, aka: string): string {
  const words = foldText([name, aka].join(" ")).split(/\s+/).filter(Boolean);
  return [...new Set(words)].join(" ");
}

/** A competition's search text in the page's language. */
export const searchText = (c: CompetitionConfig, locale: SiteLocale): string => cardSearchText(c.name, c.aka[locale]);

/** Does a competition's search text match what was typed (every word, anywhere)? */
export function matchesQuery(text: string, query: string): boolean {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  return words.every((w) => text.includes(w));
}

