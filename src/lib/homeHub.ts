import { cache } from "react";
import { COMPETITIONS, CONTINENTS, continentOf, isCupLike, type CompetitionConfig, type Continent } from "../config/competitions.ts";
import { getLeagueByCode, HOME_LEAGUES, LEAGUES, type CompetitionCode, type LeagueConfig, type SiteLocale } from "../config/leagues.ts";
import { outcomeProbabilities, type ExpectedGoals, type OutcomeProbabilities } from "../engine/match.ts";
import type { Team } from "../engine/types.ts";
import { hasClubPages } from "./clubs.ts";
import type { LeagueOutlook } from "./clubOutlook.ts";
import { FEATURED_LEAGUE, titleCard, type TitleCard } from "./homeHero.ts";
import { simOrder, type SimPack, type SimTeam } from "./homeSim.ts";
import { getLeagueData, type LeagueData } from "./leagueData.ts";
import { gameXg, preMatchModel } from "./matchPreview.ts";
import { matchPath, matchSlug } from "./matchSlug.ts";
import { loadReport, type LoadedReport } from "./oddsPage.ts";
import { moversCardSections, type Category, type OddsReport } from "./oddsReports.ts";
import { sharedLeagueOutlook } from "./sharedOutlook.ts";
import { completedRounds } from "./snapshots.ts";

export { foldText, matchesQuery, searchText } from "./competitionSearch.ts";

/*
 * The home page's "Matchday Hub" (src/app/[locale]/page.tsx): what each of its
 * sections shows, from the data the league, match and odds pages already read
 * (the same cached entries: the page adds no request of its own).
 *
 * - The hero's simulator card: three leagues in tabs, the language's featured
 *   league first (FEATURED_LEAGUE), each its top seven (titleCard), the round
 *   it's after, and what "Simulate rest of season" needs (SimPack).
 * - "Next up": the featured league's next games, with each one's home, draw
 *   and away chances from the match page's model.
 * - "Biggest movers": the featured league's latest odds report's.
 * - "Latest odds across the world": eight leagues' latest reports and leaders.
 * - The competitions by region, with what the filter matches.
 */

/** The hero card's leagues: the three most followed by the site's three languages. */
export const HERO_LEAGUES: readonly CompetitionCode[] = ["PL", "PD", "BSA"];

/** The hero card's tabs in a language: its featured league, then the other two in HERO_LEAGUES order. */
export function heroLeagues(locale: SiteLocale): LeagueConfig[] {
  const featured = FEATURED_LEAGUE[locale];
  return [featured, ...HERO_LEAGUES.filter((code) => code !== featured)].map((code) => getLeagueByCode(code)!);
}

export interface LeagueLoad {
  league: LeagueConfig;
  /** Undefined when the league's data didn't load. */
  data?: LeagueData;
  /** Null when there's none (no data, or a season the outlook can't run). */
  outlook: LeagueOutlook | null;
}

/** A league's data and shared outlook, as its league page reads them (once per render); a failure leaves them out. */
export const loadLeague = cache(async (code: CompetitionCode): Promise<LeagueLoad> => {
  const league = getLeagueByCode(code)!;
  const data = await getLeagueData(league).catch((error: unknown) => {
    console.warn(`${code}: no data for the home page:`, error);
    return undefined;
  });
  const outlook = data
    ? await sharedLeagueOutlook(league, data).catch((error: unknown) => {
        console.warn(`${code}: no outlook for the home page:`, error);
        return null;
      })
    : null;
  return { league, ...(data ? { data } : {}), outlook };
});

/** Four decimals: enough for a rating, short in the page. */
const round4 = (x: number) => Math.round(x * 10_000) / 10_000;

/**
 * What the browser needs to play the rest of a league's season (src/lib/homeSim.ts):
 * the outlook's model, the table now and the games left. None for a season
 * that's over or a league whose table the pack can't play (conferences, a
 * split, a play-off or an annual table: the league page does those).
 */
export function simPack(league: LeagueConfig, data: LeagueData, outlook: LeagueOutlook): SimPack | undefined {
  if (outlook.complete || league.groups || league.split || league.playoff || league.annual || data.tournaments) return undefined;
  const clubs = outlook.order.map((id) => outlook.clubs.get(id)!).filter(Boolean);
  const index = new Map(clubs.map((c, i) => [c.team.id, i]));
  const left = data.fixtures.filter((f) => !f.result && index.has(f.homeId) && index.has(f.awayId));
  if (!left.length) return undefined;
  const { model } = outlook;
  const teams = clubs.map((c): SimTeam => {
    const strength = model.strengths.get(c.team.id) ?? { attack: 1, defence: 1 };
    return [
      c.team.id,
      c.team.shortName,
      c.team.tla,
      c.team.crest ?? "",
      c.row.played,
      c.row.won,
      c.row.goalDifference,
      c.row.goalsFor,
      c.row.points,
      round4(strength.attack),
      round4(strength.defence),
      round4(model.homeFactor?.get(c.team.id) ?? 1),
    ];
  });
  const neutral = left.flatMap((f, i) => (f.neutral ? [i] : []));
  return {
    avgHome: round4(model.avgHomeGoals),
    avgAway: round4(model.avgAwayGoals),
    rho: round4(model.rho ?? 0),
    teams,
    games: left.flatMap((f) => [index.get(f.homeId)!, index.get(f.awayId)!]),
    ...(neutral.length ? { neutral } : {}),
    order: simOrder(league.tiebreakers),
  };
}

/** The last round played in full (the odds reports' rounds: src/lib/snapshots.ts), for "After Matchday N". */
export const roundPlayed = (data: LeagueData, now = Date.now()) => completedRounds(data.fixtures, now).at(-1)?.round;

export interface HeroTab {
  league: LeagueConfig;
  card?: TitleCard;
  /** The round the table is after (live tables only). */
  round?: number;
  sim?: SimPack;
}

export function heroTab({ league, data, outlook }: LeagueLoad, now = Date.now()): HeroTab {
  const card = titleCard(league, data, outlook);
  const round = card?.kind === "live" && data ? roundPlayed(data, now) : undefined;
  const sim = data && outlook ? simPack(league, data, outlook) : undefined;
  return { league, ...(card ? { card } : {}), ...(round ? { round } : {}), ...(sim ? { sim } : {}) };
}

/** "Next up": how many of the next games. */
export const NEXT_GAMES = 5;

export interface NextGame {
  id: number;
  kickoff: string;
  home: Team;
  away: Team;
  odds: OutcomeProbabilities;
  /** Each club's expected goals, for the dice (one likely score, never a percentage). */
  xg: ExpectedGoals;
  /** The game's page, without the locale. */
  href?: string;
}

export interface NextUp {
  league: LeagueConfig;
  /** The first game's round. */
  round: number;
  rho: number;
  games: NextGame[];
}

/**
 * A league's next games: those not played yet and not yet kicked off, soonest
 * first, each with its home, draw and away chances from the model its match
 * page uses (preMatchModel: the outlook's, as no game has been played after it).
 */
export function nextGames({ league, data, outlook }: LeagueLoad, now = Date.now(), count = NEXT_GAMES): NextUp | undefined {
  if (!data || !outlook) return undefined;
  const teams = new Map(data.teams.map((t) => [t.id, t]));
  const upcoming = data.fixtures
    .filter((f) => !f.result && Date.parse(f.utcDate) > now && teams.has(f.homeId) && teams.has(f.awayId))
    .sort((a, b) => a.utcDate.localeCompare(b.utcDate) || a.id - b.id)
    .slice(0, count);
  if (!upcoming.length) return undefined;
  const rho = outlook.model.rho ?? 0;
  const games = upcoming.map((fixture): NextGame => {
    const home = teams.get(fixture.homeId)!;
    const away = teams.get(fixture.awayId)!;
    const model = preMatchModel(league, data, fixture, outlook.model) ?? outlook.model;
    const xg = gameXg(model, fixture);
    const slug = matchSlug(league, fixture, home, away);
    return { id: fixture.id, kickoff: fixture.utcDate, home, away, odds: outcomeProbabilities(xg, model.rho ?? rho), xg: { home: round4(xg.home), away: round4(xg.away) }, ...(slug && hasClubPages(league) ? { href: matchPath(league, slug) } : {}) };
  });
  return { league, round: upcoming[0]!.matchday, rho: round4(rho), games };
}

/** "Next up" from the first league (the featured one first) with games to come; none in an off-season everywhere. */
export function firstNextUp(loads: readonly LeagueLoad[], now = Date.now()): NextUp | undefined {
  for (const load of loads) {
    const next = nextGames(load, now);
    if (next) return next;
  }
  return undefined;
}

/** "Biggest movers": how many clubs. */
export const MOVER_ROWS = 4;

export interface MoverRow {
  teamId: number;
  category: Category;
  before: number;
  now: number;
  /** In points of percentage, as the report shows it. */
  delta: number;
  /** Good news for the club: a chance up, or a relegation chance down. */
  good: boolean;
}

/**
 * A report's biggest moves, one per club (its biggest), biggest first: from
 * the report's own movers card (moversCardSections). None for a season's
 * first report or the first after a model change.
 */
export function moverRows(report: OddsReport, count = MOVER_ROWS): MoverRow[] {
  const all = moversCardSections(report, { perSide: count }).flatMap((section) =>
    [...section.up, ...section.down].map(
      (c): MoverRow => ({
        teamId: c.teamId,
        category: section.category,
        before: c.before!,
        now: c.now,
        delta: c.delta!,
        good: section.category.kind === "relegation" ? c.delta! < 0 : c.delta! > 0,
      }),
    ),
  );
  all.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.now - a.now || a.teamId - b.teamId);
  const seen = new Set<number>();
  return all.filter((r) => !seen.has(r.teamId) && seen.add(r.teamId)).slice(0, count);
}

/** "Latest odds across the world": how many leagues. */
export const ODDS_CARDS = 8;

/** Leagues with odds reports (snapshots are taken of every league with club pages but the site's own first-party ones): the home page's first. */
export function reportLeagues(): LeagueConfig[] {
  const all = LEAGUES.filter((l) => hasClubPages(l) && !l.firstParty);
  const first = HOME_LEAGUES.flatMap((code) => all.filter((l) => l.code === code));
  return [...first, ...all.filter((l) => !first.includes(l))];
}

export interface OddsCard {
  league: LeagueConfig;
  round: number;
  /** The round's snapshot day ("2026-11-29"). */
  date: string;
  /** The race the report follows (the title, or its first category). */
  category: Category;
  team?: Team;
  chance: number;
}

/** A report's leader in the race it follows (as the odds hub shows it). */
export function oddsCard({ league, report, teams }: Pick<LoadedReport, "league" | "report" | "teams">): OddsCard | undefined {
  const kind = report.lead.kind;
  const leader = [...report.rows].sort((a, b) => (b.values[kind]?.now ?? 0) - (a.values[kind]?.now ?? 0))[0];
  const chance = leader?.values[kind]?.now;
  if (!leader || chance === undefined) return undefined;
  const team = teams.get(leader.teamId);
  return { league, round: report.snapshot.round, date: report.snapshot.date, category: report.lead, ...(team ? { team } : {}), chance };
}

/**
 * The first `count` leagues' latest reports (HOME_LEAGUES first), read a few
 * at a time so the page reads no more leagues than it shows.
 */
export async function loadOddsCards(count = ODDS_CARDS): Promise<OddsCard[]> {
  const candidates = reportLeagues();
  const cards: OddsCard[] = [];
  for (let i = 0; i < candidates.length && cards.length < count; ) {
    const batch = candidates.slice(i, i + (count - cards.length));
    i += batch.length;
    const loaded = await Promise.all(batch.map((l) => loadReport(l.slug).catch(() => undefined)));
    for (const report of loaded) {
      const card = report && report.teams.size ? oddsCard(report) : undefined;
      if (card && card.team) cards.push(card);
    }
  }
  return cards.slice(0, count);
}

/** The competitions section's regions: the four continents' leagues, then the cups and continental competitions. */
export type Region = Continent | "cups";
export const REGIONS: readonly Region[] = [...CONTINENTS, "cups"];

export const regionOf = (c: CompetitionConfig): Region => (isCupLike(c) ? "cups" : continentOf(c.country));

/** Every competition by region, in config order (leagues top division first). */
export function competitionRegions(competitions: readonly CompetitionConfig[] = COMPETITIONS): { region: Region; competitions: CompetitionConfig[] }[] {
  return REGIONS.map((region) => ({ region, competitions: competitions.filter((c) => regionOf(c) === region) })).filter((g) => g.competitions.length > 0);
}

/** The chips under the header: the featured league, the home page's leagues, the Champions League and the Liga Profesional. */
export function chipCompetitions(locale: SiteLocale): CompetitionConfig[] {
  const codes = [FEATURED_LEAGUE[locale], ...HOME_LEAGUES, "UCL", "ARG"];
  return [...new Set(codes)].flatMap((code) => COMPETITIONS.filter((c) => c.code === code));
}

/** A club as the home page's compact lists draw it (src/components/HomeLists.tsx): [id, short name, code, crest]. */
export const clubTuple = (team: Pick<Team, "id" | "shortName" | "tla" | "crest">): readonly [number, string, string, string] => [team.id, team.shortName, team.tla, team.crest ?? ""];
