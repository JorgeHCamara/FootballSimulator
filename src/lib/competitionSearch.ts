import type { CompetitionConfig } from "../config/competitions.ts";
import type { SiteLocale } from "../config/leagues.ts";

/*
 * The home page's competitions filter (src/components/CompetitionBrowser.tsx):
 * each card's search text (searchText's words: the server sends the ones
 * beyond its two names, searchExtra, and the browser puts it back together,
 * cardSearch), the browser matches what's typed against it. No server code
 * here: it runs in the browser too.
 */

/** Lower case without accents: "Brasileirão" finds "brasileirao". */
export const foldText = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** What the filter matches a competition on: its name, what people also call it and its simulator's name, in the page's language (each word once). */
export function searchText(c: CompetitionConfig, locale: SiteLocale): string {
  const words = foldText([c.name, c.aka[locale], c.simulatorName[locale]].join(" ")).split(/\s+/).filter(Boolean);
  return [...new Set(words)].join(" ");
}

/**
 * Does a competition's search text match what was typed: every word typed
 * starts one of its words, or a part of a hyphenated one ("fa cup" finds the
 * FA Cup, not the FIFA Intercontinental Cup; "brasil" finds the Brasileirão;
 * "pokal" and "dfb-pokal" the DFB-Pokal)?
 */
export function matchesQuery(text: string, query: string): boolean {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  const own = text.split(/\s+/).flatMap((word) => (word.includes("-") ? [word, ...word.split("-")] : [word]));
  return words.every((w) => own.some((word) => word.startsWith(w)));
}

/**
 * The words of a competition's search text beyond its name and its
 * simulator's name (what people also call it): all the home page's
 * competition cards send for it (src/components/CompetitionBrowser.tsx), as
 * the browser has the two names already (cardSearch).
 */
export function searchExtra(c: CompetitionConfig, locale: SiteLocale): string {
  const named = new Set(foldText(`${c.name} ${c.simulatorName[locale]}`).split(/\s+/));
  return searchText(c, locale)
    .split(" ")
    .filter((w) => !named.has(w))
    .join(" ");
}

/** A card's search text from its name, its simulator's name and searchExtra's words: searchText's words (each once). */
export const cardSearch = (name: string, title: string, extra: string) => [...new Set(foldText(`${name} ${title} ${extra}`).split(/\s+/).filter(Boolean))].join(" ");
