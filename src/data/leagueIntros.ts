import type { SiteLocale } from "../config/leagues.ts";

/**
 * A hand-written sentence of a league's own per language, appended to its page's intro (src/lib/leagueIntro.ts), so
 * original text can be added later without touching the generator. Keyed by the league's slug. Empty by default.
 * Plain sentences, no dashes as punctuation.
 */
export const LEAGUE_EDITORIAL: Partial<Record<string, Partial<Record<SiteLocale, string>>>> = {};

export const leagueEditorial = (slug: string, lang: SiteLocale): string | undefined => LEAGUE_EDITORIAL[slug]?.[lang];
