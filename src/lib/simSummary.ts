import type { CupConfig } from "../config/cups.ts";
import type { LeagueConfig, SiteLocale } from "../config/leagues.ts";
import { realChampion } from "../engine/playoffs.ts";
import type { Fixture, Team, TeamId } from "../engine/types.ts";
import type { RealCupTie } from "../engine/cup.ts";
import { outcomeChance, type Outcome } from "./chancePages.ts";
import type { ClubOutlook, LeagueOutlook } from "./clubOutlook.ts";
import { listOf, percent } from "./clubText.ts";
import type { LeagueData } from "./leagueData.ts";
import { allGames } from "./leagueRefresh.ts";
import { dateLocale } from "./oddsText.ts";
import { lastResultAt } from "./sitemapDates.ts";
import { SITE_NAME, SITE_URL } from "./site.ts";

/*
 * A league page's citeable simulation summary and Dataset JSON-LD. Every number
 * comes from the shared outlook or a stored snapshot the page already reads, or
 * from the real results; nothing is invented. Cups and continental competitions
 * have no server-side 10,000-season run on this page, so their summary cites
 * the real champion or the real progress, never a made-up percentage.
 */

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type RaceKind = "relegation" | "playoffs" | "promotion" | "qualification";

export interface RankedClub {
  teamId: TeamId;
  name: string;
  chance: number;
}

const clubName = (teams: readonly Team[], id: TeamId) => teams.find((t) => t.id === id)?.name ?? "";

/** Clubs ranked by a chance, highest first; unnamed clubs dropped. Ties keep the lower team id first. */
export function rankedBy(outlook: Pick<LeagueOutlook, "clubs">, chanceOf: (club: ClubOutlook) => number | undefined, teams: readonly Team[]): RankedClub[] {
  return [...outlook.clubs.values()]
    .flatMap((club) => {
      const chance = chanceOf(club);
      const name = clubName(teams, club.team.id);
      return chance !== undefined && name ? [{ teamId: club.team.id, name, chance }] : [];
    })
    .sort((a, b) => b.chance - a.chance || a.teamId - b.teamId);
}

export const titleRace = (outlook: Pick<LeagueOutlook, "clubs">, teams: readonly Team[]) => rankedBy(outlook, (club) => outcomeChance(club, "title")?.chance, teams);

const outcomeRace = (outlook: Pick<LeagueOutlook, "clubs">, teams: readonly Team[], outcome: Outcome) => rankedBy(outlook, (club) => outcomeChance(club, outcome)?.chance, teams);

const continentalRace = (outlook: Pick<LeagueOutlook, "clubs">, teams: readonly Team[]) =>
  rankedBy(outlook, (club) => club.headline.find((h) => h.kind === "continental")?.chance, teams);

/** The second race the summary cites: relegation when the league has it, else play-offs, promotion or a continental place. */
export function secondaryRace(outlook: Pick<LeagueOutlook, "clubs">, teams: readonly Team[]): { kind: RaceKind; clubs: RankedClub[] } | undefined {
  const relegation = outcomeRace(outlook, teams, "relegation").filter((c) => c.chance > 0);
  if (relegation.length) return { kind: "relegation", clubs: relegation };
  const playoffs = outcomeRace(outlook, teams, "playoffs").filter((c) => c.chance > 0);
  if (playoffs.length) return { kind: "playoffs", clubs: playoffs };
  const promotion = outcomeRace(outlook, teams, "promotion").filter((c) => c.chance > 0);
  if (promotion.length) return { kind: "promotion", clubs: promotion };
  const qualification = continentalRace(outlook, teams).filter((c) => c.chance > 0);
  if (qualification.length) return { kind: "qualification", clubs: qualification };
  return undefined;
}

/** Clubs tied for the lead of a race (same chance as the first). */
export const leadersOf = (ranked: readonly RankedClub[]) => (ranked[0] ? ranked.filter((c) => c.chance === ranked[0]!.chance) : []);

export function formatSummaryDate(iso: string, locale: SiteLocale): string {
  return new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso));
}

/** The snapshot's takenAt when there is one, else the last real result already on the page. */
export function datasetModified(snapshotTakenAt: string | undefined, games: readonly Pick<Fixture, "utcDate" | "result">[], now = Date.now()): string | undefined {
  if (snapshotTakenAt && Number.isFinite(Date.parse(snapshotTakenAt))) return new Date(snapshotTakenAt).toISOString();
  return lastResultAt(games, now)?.toISOString();
}

export function cupGames(real: readonly RealCupTie[]): Fixture[] {
  return real.flatMap((tie) => tie.legs);
}

export function cupChampionId(cup: Pick<CupConfig, "rounds">, real: readonly RealCupTie[]): TeamId | null {
  const last = cup.rounds.at(-1);
  const final = last && real.find((t) => t.round === last.key);
  return final?.legs.length ? realChampion(final.legs) : null;
}

export function continentalChampionId(data: Pick<LeagueData, "postseason">): TeamId | null {
  return realChampion(data.postseason);
}

export interface SummaryCopy {
  sentences: [string, string];
  text: string;
}

const two = (a: string, b: string): SummaryCopy => ({ sentences: [a, b], text: `${a} ${b}` });

const namedLeaders = (clubs: readonly RankedClub[], locale: SiteLocale) => listOf(clubs.map((c) => c.name), locale);

/**
 * Two sentences for a domestic league with a shared outlook. Finished seasons
 * name the champion; a live season cites the title favourite and the second race.
 */
export function leagueSummaryCopy({
  outlook,
  teams,
  leagueName,
  season,
  locale,
  dateIso,
  seasonDone,
  nextStart,
  t,
}: {
  outlook: LeagueOutlook;
  teams: readonly Team[];
  leagueName: string;
  season: string;
  locale: SiteLocale;
  dateIso?: string;
  seasonDone: boolean;
  nextStart?: { season: string; date: string };
  t: Translate;
}): SummaryCopy | undefined {
  const count = new Intl.NumberFormat(locale).format(outlook.iterations);
  const date = dateIso ? formatSummaryDate(dateIso, locale) : undefined;
  const titles = titleRace(outlook, teams);
  const champs = leadersOf(titles.filter((c) => c.chance >= 0.995));
  if (seasonDone) {
    const club = champs.length ? namedLeaders(champs, locale) : titles[0]?.name;
    if (!club) return undefined;
    const first = t("simFinished", { league: leagueName, season, club });
    if (date && titles[0]) return two(first, t("simFinishedOutlook", { date, count, pct: percent(titles[0].chance, locale) }));
    if (nextStart) return two(first, t("simFinishedNext", nextStart));
    return two(first, t("simFinishedNoOutlook"));
  }
  const first = date ? t("simUpdated", { date, count, league: leagueName, season }) : t("simUpdatedNoDate", { count, league: leagueName, season });
  const raceLabel = (kind: RaceKind) => t(`simRace${kind[0]!.toUpperCase()}${kind.slice(1)}`);
  // Tournament seasons (Colombia, Peru) count places on the annual table, which does not decide the champion: cite the races the outlook actually has.
  if (!titles[0] || titles[0].chance <= 0) {
    const lead = secondaryRace(outlook, teams);
    if (!lead?.clubs[0]) return undefined;
    const leaders = leadersOf(lead.clubs);
    const others = (["relegation", "playoffs", "promotion", "qualification"] as RaceKind[])
      .filter((kind) => kind !== lead.kind)
      .map((kind) => {
        if (kind === "qualification") return { kind, clubs: continentalRace(outlook, teams).filter((c) => c.chance > 0) };
        const outcome = kind === "relegation" ? "relegation" : kind === "playoffs" ? "playoffs" : "promotion";
        return { kind, clubs: outcomeRace(outlook, teams, outcome).filter((c) => c.chance > 0) };
      })
      .find((race) => race.clubs[0]);
    if (leaders[0]!.chance >= 0.995) {
      return two(first, t(leaders.length > 1 ? "simSettledRaces" : "simSettledRace", { club: namedLeaders(leaders, locale), race: raceLabel(lead.kind) }));
    }
    if (others?.clubs[0]) {
      const otherLeaders = leadersOf(others.clubs);
      return two(
        first,
        t(leaders.length > 1 || otherLeaders.length > 1 ? "simLeadAndRaces" : "simLeadAndRace", {
          club: namedLeaders(leaders, locale),
          race: raceLabel(lead.kind),
          pct: percent(leaders[0]!.chance, locale),
          raceClub: namedLeaders(otherLeaders, locale),
          race2: raceLabel(others.kind),
          racePct: percent(others.clubs[0]!.chance, locale),
        }),
      );
    }
    return two(first, t(leaders.length > 1 ? "simLeadRaces" : "simLeadRace", { club: namedLeaders(leaders, locale), race: raceLabel(lead.kind), pct: percent(leaders[0]!.chance, locale) }));
  }
  const tied = leadersOf(titles);
  if (tied.length > 1) return two(first, t("simTitleOnes", { club: namedLeaders(tied, locale), pct: percent(tied[0]!.chance, locale) }));
  const second = secondaryRace(outlook, teams);
  const raceLeaders = second ? leadersOf(second.clubs) : [];
  if (second && raceLeaders[0]) {
    return two(
      first,
      t(raceLeaders.length > 1 ? "simTitleAndRaces" : "simTitleAndRace", {
        club: titles[0].name,
        pct: percent(titles[0].chance, locale),
        raceClub: namedLeaders(raceLeaders, locale),
        race: raceLabel(second.kind),
        racePct: percent(raceLeaders[0].chance, locale),
      }),
    );
  }
  if (titles[1] && titles[1].chance > 0) return two(first, t("simTitleTwo", { club: titles[0].name, pct: percent(titles[0].chance, locale), second: titles[1].name, pct2: percent(titles[1].chance, locale) }));
  return two(first, t("simTitleOne", { club: titles[0].name, pct: percent(titles[0].chance, locale) }));
}

export function cupSummaryCopy({
  cup,
  real,
  teams,
  leagueName,
  season,
  locale,
  seasonDone,
  nextStart,
  t,
}: {
  cup: Pick<CupConfig, "rounds">;
  real: readonly RealCupTie[];
  teams: readonly Team[];
  leagueName: string;
  season: string;
  locale: SiteLocale;
  seasonDone: boolean;
  nextStart?: { season: string; date: string };
  t: Translate;
}): SummaryCopy | undefined {
  if (seasonDone) {
    const id = cupChampionId(cup, real);
    const club = id !== null ? clubName(teams, id) : "";
    if (!club) return undefined;
    const first = t("simCupFinished", { league: leagueName, season, club });
    return two(first, nextStart ? t("simFinishedNext", nextStart) : t("simFinishedStay"));
  }
  const now = cup.rounds.map((r) => r.key).filter((key) => real.some((tie) => tie.round === key)).at(-1);
  if (!now) return two(t("simCupLive", { league: leagueName, season, played: 0, ties: 0 }), t("simCupStay"));
  const ties = real.filter((tie) => tie.round === now);
  const played = ties.filter((tie) => tie.legs.length > 0 && tie.legs.every((g) => g.result)).length;
  return two(t("simCupLive", { league: leagueName, season, played, ties: ties.length }), t("simCupStay"));
}

export function continentalSummaryCopy({
  data,
  teams,
  leagueName,
  season,
  locale,
  seasonDone,
  nextStart,
  t,
}: {
  data: Pick<LeagueData, "fixtures" | "postseason">;
  teams: readonly Team[];
  leagueName: string;
  season: string;
  locale: SiteLocale;
  seasonDone: boolean;
  nextStart?: { season: string; date: string };
  t: Translate;
}): SummaryCopy | undefined {
  if (seasonDone) {
    const id = continentalChampionId(data);
    const club = id !== null ? clubName(teams, id) : "";
    if (!club) return two(t("simContinentalLive", { league: leagueName, season, played: data.fixtures.filter((f) => f.result).length, total: data.fixtures.length }), t("simContinentalStay"));
    const first = t("simContinentalFinished", { league: leagueName, season, club });
    return two(first, nextStart ? t("simFinishedNext", nextStart) : t("simFinishedStay"));
  }
  const played = data.fixtures.filter((f) => f.result).length;
  return two(t("simContinentalLive", { league: leagueName, season, played, total: data.fixtures.length }), t("simContinentalStay"));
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
