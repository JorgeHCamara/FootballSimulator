import type { LeagueConfig, SiteLocale } from "../config/leagues.ts";
import type { Fixture } from "../engine/types.ts";
import type { RealCupTie } from "../engine/cup.ts";
import type { LeagueOutlook } from "./clubOutlook.ts";
import type { LeagueData } from "./leagueData.ts";
import { allGames } from "./leagueRefresh.ts";
import { lastResultAt } from "./sitemapDates.ts";
import { SITE_NAME, SITE_URL } from "./site.ts";

/*
 * Dataset JSON-LD for a competition page's live simulation. Every number comes
 * from the shared outlook or a stored snapshot the page already reads, or from
 * the real results; nothing is invented.
 */

/** The snapshot's takenAt when there is one, else the last real result already on the page. */
export function datasetModified(snapshotTakenAt: string | undefined, games: readonly Pick<Fixture, "utcDate" | "result">[], now = Date.now()): string | undefined {
  if (snapshotTakenAt && Number.isFinite(Date.parse(snapshotTakenAt))) return new Date(snapshotTakenAt).toISOString();
  return lastResultAt(games, now)?.toISOString();
}

export function cupGames(real: readonly RealCupTie[]): Fixture[] {
  return real.flatMap((tie) => tie.legs);
}

export function simulationDatasetJsonLd({
  name,
  description,
  url,
  dateModified,
  keywords,
  measures,
  inLanguage,
}: {
  name: string;
  description: string;
  url: string;
  dateModified?: string;
  keywords: string[];
  measures: string[];
  inLanguage: string;
}): Record<string, unknown> {
  return {
    "@type": "Dataset",
    name,
    description,
    url,
    inLanguage,
    creator: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    ...(dateModified ? { dateModified } : {}),
    keywords,
    variableMeasured: measures.map((measure) => ({ "@type": "PropertyValue", name: measure })),
    measurementTechnique: "Monte Carlo simulation",
    isAccessibleForFree: true,
  };
}

export function leagueDatasetMeasures(outlook: LeagueOutlook | null): string[] {
  const measures = ["Title chance"];
  if (!outlook) return measures;
  const kinds = new Set([...outlook.clubs.values()].flatMap((c) => c.headline.map((h) => h.kind)));
  if (kinds.has("relegation")) measures.push("Relegation chance");
  if (kinds.has("playoffs") || kinds.has("playoffWin")) measures.push("Play-off chance");
  if (kinds.has("promotion")) measures.push("Promotion chance");
  if (kinds.has("continental")) measures.push("Qualification chance");
  return measures;
}

export function competitionKeywords(config: Pick<LeagueConfig, "name" | "aka" | "simulatorName">, locale: SiteLocale, season: string): string[] {
  return [...new Set([config.name, config.aka[locale], config.simulatorName[locale], season, SITE_NAME, "Monte Carlo simulation"].filter(Boolean))];
}

export function gamesForStamp(kind: "league" | "cup", data: LeagueData | { real: readonly RealCupTie[]; fixtures?: Fixture[] }): Fixture[] {
  if (kind === "cup") return cupGames((data as { real: readonly RealCupTie[] }).real);
  return allGames(data as LeagueData);
}
