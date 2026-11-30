import { continents, isCupLike, isFederation, type Continent } from "../config/competitions.ts";
import type { FlagCode, SiteLocale } from "../config/leagues.ts";
import { matchesQuery, searchText } from "./competitionSearch.ts";

/*
 * The home page's competition picker (src/components/CompetitionPicker.tsx):
 * every competition of the config (continents()), by continent, then country,
 * as the header's menus order them (a federation, UEFA or CONMEBOL, first in
 * its continent, then the countries alphabetically in the page's language;
 * each country's competitions in config order). From the static config: the
 * header's menu already brings it to the browser, so the list costs no request.
 */

export interface PickerItem {
  slug: string;
  name: string;
  /** A cup or a continental competition (the trophy icon). */
  cup: boolean;
  /** What the search matches (competitionSearch.ts), with the country's name. */
  text: string;
}

export interface PickerCountry {
  country: string;
  /** The country's name in the page's language. */
  label: string;
  flag: FlagCode;
  /** The country's code tag ("ENG", "ES"); none for a federation (a globe instead). */
  tag: string;
  federation: boolean;
  items: PickerItem[];
}

export interface PickerContinent {
  continent: Continent;
  countries: PickerCountry[];
}

/** A country's code tag: "ENG", "SCT", "ES", "BR". */
export const countryTag = (flag: FlagCode) => (flag.startsWith("gb-") ? flag.slice(3) : flag).toUpperCase();

/** Every competition, grouped and ordered as the header's menus (see above). */
export function pickerGroups(locale: SiteLocale, countryName: (country: string) => string): PickerContinent[] {
  return continents().map(({ continent, countries }) => ({
    continent,
    countries: countries
      .map((group): PickerCountry => {
        const label = countryName(group.country);
        const federation = isFederation(group);
        return {
          country: group.country,
          label,
          flag: group.flag,
          tag: federation ? "" : countryTag(group.flag),
          federation,
          items: group.leagues.map((c) => ({ slug: c.slug, name: c.name, cup: isCupLike(c), text: `${searchText(c, locale)} ${label.toLowerCase()}` })),
        };
      })
      .sort((a, b) => Number(b.federation) - Number(a.federation) || a.label.localeCompare(b.label, locale)),
  }));
}

/** The groups with only the competitions matching the query (every word, accents ignored); empty groups dropped. */
export function filterPicker(groups: readonly PickerContinent[], query: string): PickerContinent[] {
  if (!query.trim()) return [...groups];
  return groups
    .map((g) => ({ ...g, countries: g.countries.map((c) => ({ ...c, items: c.items.filter((i) => matchesQuery(i.text, query)) })).filter((c) => c.items.length > 0) }))
    .filter((g) => g.countries.length > 0);
}

/** The picker's competitions in list order (the keyboard's order). */
export const pickerItems = (groups: readonly PickerContinent[]) => groups.flatMap((g) => g.countries.flatMap((c) => c.items));
