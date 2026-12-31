import { undrawnRound, type CupConfig } from "../config/cups.ts";
import type { LeagueConfig, SiteLocale } from "../config/leagues.ts";

/*
 * A competition page's title and meta description (src/app/[locale]/[league]/page.tsx), apart from Next's render so
 * every page can be checked in every language (issue #182: descriptions that fit the result snippet, titles that fit
 * the tab, "calculadora" where Spanish-speaking searches use it).
 */

/** Which set of texts a page uses: league, play-off league, continental competition, or cup. */
export type Wording =
  | "estadual"
  | "league"
  | "stages"
  | "promotionPath"
  | "reducido"
  | "leagueAmericas"
  | "leagueAsia"
  | "zones"
  | "tournaments"
  | "liguilla"
  | "playoffs"
  | "continental"
  | "continentalGroups"
  | "cup"
  | "cupBracket";

/** A competition page's wording, from its config. */
export function hubWording(competition: { kind: "cup"; cup: CupConfig } | { kind: "league"; league: LeagueConfig }): Wording {
  // A fixed bracket (Coppa Italia) has no draws to talk about.
  if (competition.kind === "cup") return competition.cup.rounds.some(undrawnRound) ? "cupBracket" : "cup";
  const { league } = competition;
  if (league.estadual) return "estadual";
  return league.continental
    ? league.groups
      ? "continentalGroups"
      : "continental"
    : league.promotionPath
      ? "promotionPath" // Primera B: two tournaments (round robin, groups, final), the aggregate table and the promotion path
      : league.split && league.playoff?.seedFromGroups
        ? "stages" // Série C: a first stage, promotion groups and a final
        : league.playoff?.titleRound !== undefined
          ? "reducido" // Primera Nacional: zone tables, the zone winners' final and the Reducido
          : league.playoff?.seedFromGroups
            ? "zones" // Argentina: zone tables and a title play-off
            : league.annual
              ? "tournaments" // several tournaments a year and an annual table (Colombia, Uruguay, Paraguay)
              : league.playoff?.title && !league.groups
                ? "liguilla" // one table and a title play-off (Liga MX)
                : league.zones.some((z) => z.kind === "playoffs")
                  ? "playoffs" // decided by play-offs rather than relegation and European places (MLS)
                  : [...league.zones, ...(league.groups ?? []).flatMap((g) => g.zones ?? [])].some((z) => z.kind === "libertadores")
                    ? "leagueAmericas" // continental places are the Libertadores, not Europe
                    : league.zones.some((z) => z.kind === "aclElite")
                      ? "leagueAsia" // the AFC Champions League
                      : "league";
}

export const META_KEYS: Record<Wording, { title: string; description: string }> = {
  estadual: { title: "leagueTitle", description: "estadualDescription" },
  league: { title: "leagueTitle", description: "leagueDescription" },
  leagueAmericas: { title: "leagueTitle", description: "leagueDescriptionAmericas" },
  leagueAsia: { title: "leagueTitle", description: "leagueDescriptionAsia" },
  zones: { title: "leagueTitle", description: "zonesDescription" },
  stages: { title: "leagueTitle", description: "stagesDescription" },
  promotionPath: { title: "leagueTitle", description: "promotionPathDescription" },
  reducido: { title: "leagueTitle", description: "reducidoDescription" },
  tournaments: { title: "leagueTitle", description: "tournamentsDescription" },
  liguilla: { title: "leagueTitle", description: "liguillaDescription" },
  continental: { title: "continentalTitle", description: "continentalDescription" },
  continentalGroups: { title: "continentalGroupsTitle", description: "continentalGroupsDescription" },
  playoffs: { title: "leagueTitle", description: "leagueDescriptionPlayoffs" },
  cup: { title: "cupTitle", description: "cupDescription" },
  cupBracket: { title: "cupTitleBracket", description: "cupDescriptionBracket" },
};

/**
 * Spanish pages whose searches say "calculadora" (Search Console, Nov 2026: "calculadora liga betplay", "calculadora
 * liga pro", "calculadora liga chilena", "calculadora brasileirao"…): the Latin American leagues and the Brasileirão.
 * Their Spanish title says it once (Metadata.leagueTitleCalc); nothing else changes.
 */
const CALCULADORA_COUNTRIES = new Set(["Argentina", "Brazil", "Chile", "Colombia", "Ecuador", "Mexico", "Paraguay", "Peru", "Uruguay"]);
const calculadora = (competition: LeagueConfig | CupConfig, lang: SiteLocale) =>
  lang === "es" && !("kind" in competition) && !competition.continental && CALCULADORA_COUNTRIES.has(competition.country) && (competition.country !== "Brazil" || competition.code === "BSA");

/** The values a page's metadata messages take: its simulator's name, the competition's, and the season shown. */
export const seoValues = (competition: LeagueConfig | CupConfig, lang: SiteLocale, season: string) => ({ simulator: competition.simulatorName[lang], league: competition.name, aka: competition.aka[lang], season });

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** The longest a title may be, " | FootSimu" (the layout's) included: what a search result shows. */
export const TITLE_MAX = 70;
/** The longest a description may be: what a search result's snippet shows. */
export const DESCRIPTION_MAX = 155;
const SUFFIX = " | FootSimu";
const fits = (title: string) => title.length + SUFFIX.length <= TITLE_MAX;

/**
 * High-impression LATAM competitions (Search Console, Sep–Dec 2026): titles, H1s and descriptions that match the
 * queries people actually type ("simulador liga betplay", "liga 1 peru", "simulador copa do brasil", "simulador
 * libertadores"), with the active season, in EN/PT/ES. Message keys use underscores (next-intl nested keys).
 */
export const LATAM_SEO_SLUGS = ["colombia-primera-a", "peru-liga-1", "copa-do-brasil", "copa-libertadores", "ecuador-ligapro", "liga-mx"] as const;
export const latamSeoKey = (slug: string) => ((LATAM_SEO_SLUGS as readonly string[]).includes(slug) ? slug.replace(/-/g, "_") : undefined);

/**
 * A competition page's title (without " | FootSimu", which the layout adds), H1 and meta description. The title is the
 * first that fits TITLE_MAX of: a LATAM override, the wording's own ("Premier League Simulator 2026/27 – Predict the
 * Table"), then the simulator and the season alone (a long name: "Simulador de la Primera División de Paraguay 2026").
 * A Spanish page whose searches say "calculadora" tries "Simulador y calculadora de la Liga BetPlay 2026", then
 * "Calculadora de la Liga BetPlay 2026", first, unless a LATAM title already fits.
 */
export function hubMeta(competition: LeagueConfig | CupConfig, wording: Wording, lang: SiteLocale, season: string, t: Translate): { title: string; description: string; h1: string } {
  const values = seoValues(competition, lang, season);
  const keys = META_KEYS[wording];
  const latam = latamSeoKey(competition.slug);
  // "de la Liga BetPlay": the simulator's name without its first word ("Simulador").
  const of = values.simulator.replace(/^Simulador /, "");
  const calc = keys.title === "leagueTitle" && calculadora(competition, lang) && of !== values.simulator ? [t("leagueTitleCalc", { of, season }), t("leagueTitleCalcShort", { of, season })] : [];
  const latamTitle = latam ? t(`latam.${latam}.title`, values) : undefined;
  const titles = [...(latamTitle ? [latamTitle] : []), ...calc, t(keys.title, values), t("titlePlain", values)];
  // The competition's other name, where it isn't the simulator's own ("Campeonato Brasileiro", "Carabao Cup"): in
  // brackets after the simulator's, when the description still fits; never the same name twice ("(Premier League)").
  // Of a list ("Copa da Liga Inglesa, Carabao Cup"), only the names the simulator's doesn't already say ("Carabao Cup").
  const said = (name: string) => values.simulator.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(values.league.toLowerCase());
  const otherName = values.aka.split(", ").filter((name) => !said(name)).join(", ");
  const latamDescription = latam ? t(`latam.${latam}.description`, values) : undefined;
  const descriptions = [...(latamDescription ? [latamDescription] : []), ...(otherName ? [t(keys.description, { ...values, simulator: `${values.simulator} (${otherName})` })] : []), t(keys.description, values)];
  const h1 = latam ? t(`latam.${latam}.h1`, values) : values.simulator;
  return { title: titles.find(fits) ?? titles.at(-1)!, description: descriptions.find((d) => d.length <= DESCRIPTION_MAX) ?? descriptions.at(-1)!, h1 };
}
