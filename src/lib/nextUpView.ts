import { getTranslations } from "next-intl/server";
import { isCup, type CompetitionConfig } from "../config/competitions.ts";
import { cupForSeason, cupSeasonYear, type CupConfig } from "../config/cups.ts";
import type { LeagueConfig, SiteLocale } from "../config/leagues.ts";
import type { Team } from "../engine/types.ts";
import { percent } from "./clubText.ts";
import { hasClubPages } from "./clubs.ts";
import type { LeagueOutlook } from "./clubOutlook.ts";
import { getCupData } from "./cupData.ts";
import { moverRows } from "./homeHub.ts";
import { compactKickoffText } from "./kickoffText.ts";
import { getLeagueData, type LeagueData } from "./leagueData.ts";
import { cupNextRound, dayKey, leagueNextRound, roundClub, roundGameData, type NextRoundData, type RoundClub, type RoundGameData } from "./nextRound.ts";
import { loadReport, type LoadedReport } from "./oddsPage.ts";
import { latestReportPath, type Category } from "./oddsReports.ts";
import { dateLocale } from "./oddsText.ts";
import { dayHeading, dayRange, shortDay } from "./roundText.ts";
import { sharedLeagueOutlook } from "./sharedOutlook.ts";

/*
 * "Next up" and "Biggest movers" as the browser draws them (src/components/NextUpHub.tsx),
 * one competition at a time: the home page's server render builds its default
 * competition's, /api/next-round any other's (from the data cache only). The
 * same shape both ways, small: the round's shown games, compact, and four
 * movers' rows, with the few texts that depend on the data.
 */

/**
 * A movers row: [club, "Champions League 28% → 47%" (a cup: "v Wrexham"), the chip ("+19", a cup's "87%"),
 * good news (1), bad (-1) or neither (0), the chip's title, the chance now and before (whole percentages; -1: none)].
 */
export type MoverRowData = readonly [club: RoundClub, line: string, chip: string, tone: 1 | -1 | 0, title: string, now: number, before: number];

export interface MoversView {
  cup: boolean;
  /** "Premier League, after Matchday 13", "FA Cup, Second Round". */
  sub: string;
  /** What the bar shows: [filled, faint] ("Chance now", "A round earlier"), or a cup's one ("Chance to reach the Third Round"). */
  legend: readonly string[];
  rows: readonly MoverRowData[];
  /** The odds report: [address without the locale, label]. */
  link?: readonly [string, string];
}

export interface NextUpView {
  slug: string;
  name: string;
  cup: boolean;
  /** "Matchday 14", "Second Round". */
  round: string;
  /** The competition's page (without the locale): the whole round. */
  page: string;
  /** The competition's time zone (the first paint's dates and times). */
  tz: string;
  /** Games left in the round. */
  total: number;
  games: readonly RoundGameData[];
  movers?: MoversView;
  /** The server's dates and times for the first paint (the browser's own replace them once it runs; see src/lib/roundText.ts). */
  initial?: { tabs: Readonly<Record<string, string>>; days: Readonly<Record<string, string>>; range: string; times: Readonly<Record<number, string>> };
}

const capitalise = (text: string, locale: SiteLocale) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
const whole = (share: number) => Math.round(share * 100);

/** A league's latest odds report (undefined: none, or it didn't load). */
type ReadReport = (league: LeagueConfig) => Promise<LoadedReport | undefined>;

const readLatestReport: ReadReport = async (league) => (hasClubPages(league) && !league.firstParty ? loadReport(league.slug).catch(() => undefined) : undefined);

/** A league's view, from its data and outlook (as its pages read them) and its latest odds report, read only once it has a round to come. */
async function leagueView(league: LeagueConfig, data: LeagueData, outlook: LeagueOutlook | null, readReport: ReadReport, locale: SiteLocale, now: number): Promise<NextUpView | undefined> {
  const next = leagueNextRound(league, data, outlook, now);
  if (!next || !("matchday" in next.round)) return undefined;
  const [odds, report] = await Promise.all([getTranslations({ locale, namespace: "Odds" }), readReport(league)]);
  const round = odds("round", { n: next.round.matchday });
  return { ...base(next, round), ...(report?.latest ? { movers: await leagueMovers(report, locale) } : {}) };
}

/** A cup's view, from its data (as its page reads it). */
async function cupView(given: CupConfig, locale: SiteLocale, now: number): Promise<NextUpView | undefined> {
  const data = await getCupData(given);
  // The season's own rounds (CupConfig.formats), as its page plays them.
  const cup = cupForSeason(given, cupSeasonYear(data.seasonKey));
  const next = cupNextRound(cup, data, now);
  if (!next || !("cupRound" in next.round)) return undefined;
  const [t, c] = await Promise.all([getTranslations({ locale, namespace: "NextUp" }), getTranslations({ locale, namespace: "Cup" })]);
  const round = c(`round.${next.round.cupRound.key}`);
  const reach = next.round.next ? t("cupReach", { round: c(`round.${next.round.next.key}`) }) : t("cupWin", { cup: cup.name });
  const clubs = next.games.flatMap((g) => [
    [g.home, g.away],
    [g.away, g.home],
  ]) as [Team, Team][];
  const seen = new Set<number>();
  const rows = clubs
    .filter(([club]) => !seen.has(club.id) && seen.add(club.id))
    .map(([club, other]) => ({ club, other, chance: next.advance?.get(club.id) ?? 0 }))
    .sort((a, b) => b.chance - a.chance || a.club.id - b.club.id)
    .slice(0, 4)
    .map(({ club, other, chance }): MoverRowData => [roundClub(club), t("versus", { club: other.shortName || other.name }), percent(chance, locale), 0, `${reach}: ${percent(chance, locale)}`, whole(chance), -1]);
  return { ...base(next, round), movers: { cup: true, sub: `${cup.name}, ${round}`, legend: [reach], rows } };
}

function base(next: NextRoundData, round: string): Omit<NextUpView, "movers"> {
  const c = next.competition;
  return { slug: c.slug, name: c.name, cup: next.cup, round, page: `/${c.slug}`, tz: next.timeZone, total: next.total, games: next.games.map(roundGameData) };
}

/** A league report's biggest movers (moverRows), as the card shows them. */
async function leagueMovers(loaded: LoadedReport, locale: SiteLocale): Promise<MoversView> {
  const [home, t, odds, club, zones] = await Promise.all([
    getTranslations({ locale, namespace: "Home" }),
    getTranslations({ locale, namespace: "NextUp" }),
    getTranslations({ locale, namespace: "Odds" }),
    getTranslations({ locale, namespace: "Club" }),
    getTranslations({ locale, namespace: "Zones" }),
  ]);
  const { league, report, teams } = loaded;
  const round = odds("round", { n: report.snapshot.round });
  const topic = (c: Category) => capitalise(c.kind === "continental" ? zones(c.zone) : club(`topic.${c.kind}`), locale);
  const rows = moverRows(report).flatMap((row): MoverRowData[] => {
    const team = teams.get(row.teamId);
    if (!team) return [];
    const line = `${topic(row.category)} ${percent(row.before, locale)} → ${percent(row.now, locale)}`;
    const chip = row.delta > 0 ? `+${row.delta}` : `−${-row.delta}`;
    return [[roundClub(team), line, chip, row.good ? 1 : -1, home(row.good ? "moverGood" : "moverBad", { club: team.shortName }), whole(row.now), whole(row.before)]];
  });
  return {
    cup: false,
    sub: home("moversSub", { league: league.name, round }),
    legend: [t("legendNow"), t("legendBefore")],
    rows,
    link: [latestReportPath(league), home("readReport", { round })],
  };
}

/** The first paint's dates and times, in the competition's time zone. */
export function withInitial(view: NextUpView, locale: SiteLocale): NextUpView {
  const lang = dateLocale(locale);
  const tabs: Record<string, string> = {};
  const days: Record<string, string> = {};
  const times: Record<number, string> = {};
  for (const [id, kickoff] of view.games) {
    tabs[dayKey(kickoff, view.tz)] ??= shortDay(kickoff, lang, view.tz);
    days[dayKey(kickoff, view.tz)] ??= dayHeading(kickoff, lang, view.tz);
    times[id] = compactKickoffText(kickoff, lang, view.tz).time.replace(/ GMT.*$/, "");
  }
  const first = view.games[0]?.[1];
  const last = view.games.at(-1)?.[1];
  return { ...view, initial: { tabs, days, range: first && last ? dayRange(first, last, lang, view.tz) : "", times } };
}

/**
 * A competition's view, read as its own page reads it (inside cacheOnly: only
 * from the data cache), or undefined when it has no round to come. A league
 * whose data doesn't load throws (the route answers "no data").
 */
export async function loadNextUpView(competition: CompetitionConfig, locale: SiteLocale, now = Date.now()): Promise<NextUpView | undefined> {
  if (isCup(competition)) return cupView(competition, locale, now);
  const league = competition;
  const data = await getLeagueData(league);
  // Null for a competition the site has no season outlook of (a continental one): its games, without chances.
  const outlook = await sharedLeagueOutlook(league, data);
  return leagueView(league, data, outlook, readLatestReport, locale, now);
}

/**
 * The home page's default view: the first of the hero's leagues (the
 * language's featured one first) with a round to come, from what the page has
 * already read, and that same league's latest report. So a featured league in
 * its off-season hands both "Next up" and "Biggest movers" to the next one,
 * and one report is read whichever league it is.
 */
export async function homeNextUpView(
  loads: readonly { league: LeagueConfig; data?: LeagueData; outlook: LeagueOutlook | null }[],
  locale: SiteLocale,
  now = Date.now(),
  readReport: ReadReport = readLatestReport,
): Promise<NextUpView | undefined> {
  for (const { league, data, outlook } of loads) {
    const view = data && outlook ? await leagueView(league, data, outlook, readReport, locale, now) : undefined;
    if (view) return withInitial(view, locale);
  }
  return undefined;
}
