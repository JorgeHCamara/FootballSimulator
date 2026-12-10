import { getLeagueBySlug, LEAGUES, type LeagueConfig, type SiteLocale, type ZoneKind } from "../config/leagues.ts";
import type { Team } from "../engine/types.ts";
import { clubChancePath, snapshotOpen, snapshotOutcomes } from "./chancePages.ts";
import { featuredChances, type ClubOutlook, type HeadlineChance, type LeagueOutlook } from "./clubOutlook.ts";
import { hasClubPages } from "./clubs.ts";
import { CLUB_CHANCE_PAGES_INDEXED, clubPageIndexed, matchPageIndexed, seasonSettled } from "./indexPolicy.ts";
import { listOf, ordinal, percent } from "./clubText.ts";
import { getLeagueData, noDataCache, type LeagueData } from "./leagueData.ts";
import { INDEX_NEXT_DAYS, INDEX_PAST_DAYS, matchesBetween } from "./matches.ts";
import { readSnapshots, seasonReports } from "./oddsReports.ts";
import { countRead, memoPerRequest, noteReads } from "./requestScope.ts";
import { sharedLeagueOutlook } from "./sharedOutlook.ts";
import { allGames } from "./leagueRefresh.ts";
import { lastResultAt } from "./sitemapDates.ts";
import { isSettled, settleTime } from "./settledMatch.ts";
import { readFor } from "./berthData.ts";
import { getCupDraw } from "./cupData.ts";
import { awaitsFixedTie, continentalGames, cupGames, keptCopyBehind, otherCompetitions, sharesEspnIds, type CompetitionGame } from "./clubCompetitions.ts";
import { isNotCached } from "./cacheOnly.ts";
import { CLUB_RETRY_SECONDS } from "./costChoices.ts";
import { keyedByParts } from "./dataCacheKey.ts";
import { unstable_cache } from "next/cache.js";

/** A domestic league's outlook: the shared one, as its league, club and chance pages read it. */
export interface LoadedLeague {
  league: LeagueConfig;
  data: LeagueData;
  outlook: LeagueOutlook;
  /** The season the pages cover: "2026/27", or a season of several tournaments by its year ("2026", not "Clausura 2026"). */
  season: string;
}

export interface LoadedClub extends LoadedLeague {
  club: ClubOutlook;
  team: Team;
}

/** A league with club pages and its shared outlook, or undefined (an unknown league, or none worked out: a 404). */
export function loadLeague(leagueSlug: string): Promise<LoadedLeague | undefined> {
  // Once per request (#222): the page and its metadata both ask.
  return memoPerRequest(`load-league:${leagueSlug}`, async () => {
    const league = getLeagueBySlug(leagueSlug);
    if (!league || !hasClubPages(league)) return undefined;
    const data = await getLeagueData(league);
    const outlook = await sharedLeagueOutlook(league, data);
    if (!outlook) return undefined;
    const season = data.tournaments ? (data.season.split(" ").at(-1) ?? data.season) : data.season;
    return { league, data, outlook, season };
  });
}

/**
 * A club's page data: its league, the league's outlook (the shared one: every
 * club page of the league, and the league page, read the same simulated
 * seasons) and its own. Undefined for an unknown league or club (a 404).
 */
export async function loadClub(leagueSlug: string, teamSlug: string): Promise<LoadedClub | undefined> {
  const league = getLeagueBySlug(leagueSlug);
  if (!league || !hasClubPages(league)) return undefined;
  const data = await getLeagueData(league);
  const team = data.teams.find((t) => t.slug === teamSlug);
  if (!team) return undefined;
  const loaded = await loadLeague(leagueSlug);
  const club = loaded?.outlook.clubs.get(team.id);
  if (!loaded || !club) return undefined;
  return { ...loaded, club, team };
}

/**
 * The club's games still to play in the other competitions it's in (#269): its country's cups, its continent's
 * competitions and FIFA's (otherCompetitions), each from the data the site already keeps for its own page, read as
 * the Brasileirão's berths read it (readFor): cache-only while the site runs, so a club page never calls a feed for
 * it, and untracked, so the page keeps its own clock and tags (its league's) instead of being rebuilt whenever one of
 * those competitions changes. A competition that isn't cached, or fails, is left out. None for a league whose clubs
 * aren't numbered as ESPN numbers them (sharesEspnIds); with the sample data, the fixed-ties cups' only.
 *
 * A competition not cached yet, or a fixed tie decided but not in the kept draw yet (awaitsFixedTie), would have left
 * the page without that game for a day (#273: Palmeiras's Challenger Cup, on the deployment that changed the
 * Intercontinental Cup's config, and so its draw's key): the page is then kept an hour instead (retrySoon).
 *
 * A kept draw past its keep time is the other way to miss one (#275). A cache-only read of a stale entry gets the
 * stale copy: Next refreshes it in the background, and that refresh, run cache-only too, is refused (its ESPN
 * request throws NotCached, which Next only logs). With nothing else reading the draw (uat: no refresh job, and each
 * deployment's cup page comes from its build), Palmeiras's pages kept the draw from before the Derby of the Americas
 * and showed no game. So a draw found behind the clock for the club (keptCopyBehind: its own game is over and has no
 * result), or unable to place a tie its results decided, is marked on this server (behindDraws), and for the next
 * hour the club pages rendered here read it as the cup's own page does: a fresh entry is returned as it is (nothing
 * fetched), a stale one is refreshed in the background, as any page read of it would be, until a read finds it up to
 * date for its club. The page itself comes back within the hour (retrySoon). Not in the same render: Next starts one
 * refresh of an entry per render, and the cache-only read has already started (and lost) it.
 *
 * What it found is written on the page's cache-reads line, in full ("club": "CDB=ok,ICC=behind,LIB=cold,games=1", or
 * "skipped" when the league's ids can't be matched), so a page that checked nothing doesn't read as "no games".
 */
export async function clubOtherGames(league: LeagueConfig, data: LeagueData, team: Pick<Team, "id">, now = Date.now()): Promise<CompetitionGame[]> {
  const ids = sharesEspnIds(data);
  if (!ids) {
    noteReads("club", `skipped:${data.source}/${data.provider ?? "none"}`);
    return [];
  }
  const build = process.env.NEXT_PHASE === "phase-production-build";
  const { cups, continental } = otherCompetitions(league);
  const sample = ids === "sample";
  let retry = false;
  const found: string[] = [];
  const missed = (code: string) => (error: unknown): CompetitionGame[] => {
    const cold = isNotCached(error);
    if (cold) retry = true;
    found.push(`${code}=${cold ? "cold" : "failed"}`);
    return [];
  };
  const games = await Promise.all([
    ...cups
      .filter((cup) => !sample || cup.rounds.some((r) => r.fixedTies))
      .map((cup) => {
        // Marked behind on this server: read as the cup's own page reads it (refreshed if stale), else cache-only.
        const refresh = !build && behindDraws.due(cup.code, now);
        return readFor(build, () => getCupDraw(cup), refresh).then((draw) => {
          const behind = keptCopyBehind(team.id, draw.real.flatMap((tie) => tie.legs), now) || awaitsFixedTie(team.id, cup, draw);
          found.push(`${cup.code}=${behind ? "behind" : "ok"}${refresh ? "+refresh" : ""}`);
          if (behind && !build) {
            retry = true;
            behindDraws.mark(cup.code, now);
          } else if (refresh) behindDraws.clear(cup.code);
          return cupGames(team.id, cup, draw, now);
        }, missed(cup.code));
      }),
    ...(sample
      ? []
      : continental.map((c) =>
          readFor(build, () => getLeagueData(c)).then((d) => {
            if (sharesEspnIds(d) !== "espn") {
              found.push(`${c.code}=skipped`);
              return [];
            }
            found.push(`${c.code}=ok`);
            return continentalGames(team.id, c, d, now);
          }, missed(c.code)),
        )),
  ]);
  const all = games.flat();
  noteReads("club", [...found.sort(), `games=${all.length}`, ...(retry && !build ? ["retry"] : [])].join(","));
  if (retry && !build) await retrySoon();
  return all;
}

/**
 * The cups whose kept draw a club page rendered on this server found behind (clubOtherGames, #275), each until an hour
 * after (CLUB_RETRY_SECONDS): this server's memory only, no data cache read or write, so a new instance starts with
 * none and marks a draw again when its pages find it behind.
 */
export class BehindDraws {
  private readonly until = new Map<string, number>();
  private readonly keepMs: number;
  constructor(keepMs = CLUB_RETRY_SECONDS * 1000) {
    this.keepMs = keepMs;
  }
  mark(code: string, now: number): void {
    this.until.set(code, now + this.keepMs);
  }
  /** The draw read again and found up to date: back to cache-only reads. */
  clear(code: string): void {
    this.until.delete(code);
  }
  due(code: string, now: number): boolean {
    const until = this.until.get(code);
    if (until === undefined) return false;
    if (until > now) return true;
    this.until.delete(code);
    return false;
  }
}

const behindDraws = new BehindDraws();

/**
 * Keeps the page CLUB_RETRY_SECONDS at most (clubOtherGames): a tiny entry, tracked (a page follows the shortest-lived
 * entry it reads), with no tag and nothing fetched; read only by a page that missed a game. Its read is counted as
 * "club-retry" in the page's cache-reads line.
 */
async function retrySoon(): Promise<void> {
  try {
    countRead("club-retry");
    await unstable_cache(keyedByParts(async () => true), ["club-retry"], { revalidate: CLUB_RETRY_SECONDS })();
  } catch (error) {
    if (!noDataCache(error)) throw error;
  }
}

/** Where a club stands: "Arsenal are 3rd in the Premier League table with 24 points from 9 games." (or before its first game, or once the season is over). */
export function clubStanding(loaded: LoadedClub, locale: SiteLocale, t: Translate): string {
  const { outlook, club, team, league } = loaded;
  const { row } = club;
  const table =
    outlook.scope === "eachTable" && club.group
      ? t("tableGroup", { group: club.group[locale] })
      : outlook.scope === "annual"
        ? t("tableAnnual", { league: league.name })
        : t("tableLeague", { league: league.name });
  const position = ordinal(row.position, locale);
  if (row.played === 0) return t("summaryStart", { club: team.name });
  if (outlook.complete) return t("summaryFinal", { club: team.name, position, table, points: row.points });
  return t("summaryPosition", { club: team.name, position, table, points: row.points, played: row.played });
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** A headline chance's name: "title", "Champions League", "relegation"… */
export const topicName = (h: HeadlineChance, t: Translate, tz: Translate) =>
  h.kind === "continental" ? tz(h.zone) : h.kind === "playoffWin" ? (h.name ?? t("topic.playoffs")) : t(`topic.${h.kind}`);

/** The page heading (and title): "Arsenal 2026/27: title, Champions League and relegation chances". */
export function clubHeading(loaded: LoadedClub, locale: SiteLocale, t: Translate, tz: Translate): string {
  const topics = loaded.club.headline.map((h) => topicName(h, t, tz));
  const values = { club: loaded.team.name, season: loaded.season };
  return topics.length ? t("h1", { ...values, topics: listOf(topics, locale) }) : t("h1Plain", values);
}

/** The line under the club's name: "2026/27 · Title, Champions League and relegation chances". */
export function clubSubtitle(loaded: LoadedClub, locale: SiteLocale, t: Translate, tz: Translate): string {
  const topics = loaded.club.headline.map((h) => topicName(h, t, tz));
  if (!topics.length) return t("subtitlePlain", { season: loaded.season });
  const list = listOf(topics, locale);
  // English starts with the topics ("Title, …"); Portuguese and Spanish with "Chances de" / "Probabilidades de".
  return t("subtitle", { season: loaded.season, topics: locale === "en" ? list.charAt(0).toUpperCase() + list.slice(1) : list });
}

/** The chances a club's card and link preview show (see featuredChances), named as the card names them. */
export function clubCardChances(loaded: Pick<LoadedClub, "club">, locale: SiteLocale, t: Translate, tz: Translate): { label: string; value: string; chance: number; zone: ZoneKind }[] {
  return featuredChances(loaded.club).map((c) => ({
    label: c.kind === "continental" || c.kind === "zone" ? tz(c.zone) : c.kind === "playoffWin" ? (c.name ?? t("card.chance.playoffs")) : t(`card.chance.${c.kind}`),
    value: percent(c.chance, locale),
    chance: c.chance,
    zone: c.zone,
  }));
}

/** The meta description: the card's chances, then what's on the page. */
export function clubDescription(loaded: LoadedClub, locale: SiteLocale, t: Translate, tz: Translate): string {
  const stats = clubCardChances(loaded, locale, t, tz)
    .map((c) => `${c.label} ${c.value}`)
    .join(", ");
  const values = { club: loaded.team.name, league: loaded.league.name, season: loaded.season, count: new Intl.NumberFormat(locale).format(loaded.outlook.iterations) };
  return stats ? t("metaDescription", { ...values, stats }) : t("metaDescriptionPlain", values);
}

/**
 * The chance pages search engines are given (src/lib/chancePages.ts), from
 * the league's latest snapshot (none worked out here). A league's races are in
 * its page's Chances view (no pages of their own since issue #171), and a
 * club's are out of search (CLUB_CHANCE_PAGES_INDEXED, src/lib/indexPolicy.ts);
 * were they indexed, each club's while the outcome is still open for it
 * (before the season's first snapshot, every club's, from the last season's
 * outcomes).
 */
async function chancePaths(league: LeagueConfig, data: LeagueData): Promise<string[]> {
  if (!CLUB_CHANCE_PAGES_INDEXED || data.fixtures.every((f) => f.result)) return [];
  const season = seasonReports(await readSnapshots(league.code), data.seasonKey);
  const latest = season?.snapshots.at(-1);
  if (!latest) return [];
  const current = season!.seasonKey === data.seasonKey;
  const outcomes = snapshotOutcomes(league, latest);
  return data.teams.flatMap((team) => {
    if (!team.page) return [];
    const chances = current ? latest.teams[String(team.id)]?.chances : undefined;
    return outcomes.filter((o) => !chances || snapshotOpen(o, chances)).map((o) => clubChancePath(team.page!, o));
  });
}

/**
 * Every club page's path (without the locale), every match page's for games
 * inside the index window (INDEX_PAST_DAYS ago to INDEX_NEXT_DAYS ahead), and
 * the chance pages (chancePaths), league by league (`leagues`: every league
 * with club pages, or only those asked for; `pastDays`: how far back the
 * games go, INDEX_PAST_DAYS unless asked for fewer); a league whose data
 * can't load is left out. `results`: when each league's results last changed,
 * by its slug (lastResultAt; undefined before its first result), for the
 * sitemap's dates.
 */
export async function clubAndMatchPaths(
  now = Date.now(),
  { leagues = LEAGUES.filter(hasClubPages), pastDays = INDEX_PAST_DAYS }: { leagues?: readonly LeagueConfig[]; pastDays?: number } = {},
): Promise<{ clubs: string[]; matches: string[]; chances: string[]; results: Map<string, Date | undefined>; settled: Map<string, Date>; seasonsOver: Set<string> }> {
  const day = 86_400_000;
  const pages = await Promise.all(
    leagues.map((league) =>
      getLeagueData(league).then(
        async (data) => {
          const shown = matchesBetween(league, data, now - pastDays * day, now + INDEX_NEXT_DAYS * day);
          return {
            // Only the pages search engines are pointed at (src/lib/indexPolicy.ts): the home leagues' clubs while their
            // season is on (not settled), no match pages for now.
            clubs: clubPageIndexed(league, data) ? data.teams.flatMap((team) => (team.page ? [team.page] : [])) : [],
            // Its season settled: its latest odds report leaves the sitemap too.
            seasonOver: seasonSettled(league, data),
            matches: shown.filter((m) => matchPageIndexed(m.fixture.utcDate, now)).map((m) => m.path),
            // Settled games' pages: since when (they no longer change with the league's results).
            settled: shown.flatMap((m) => (isSettled(m, now) ? [[m.path, new Date(settleTime(m.slug))] as const] : [])),
            chances: await chancePaths(league, data).catch(() => []),
            result: [league.slug, lastResultAt(allGames(data), now)] as const,
          };
        },
        (error: unknown) => {
          console.warn(`sitemap: no club or match pages for ${league.code}:`, error);
          return { clubs: [], matches: [], chances: [], settled: [], seasonOver: false, result: undefined };
        },
      ),
    ),
  );
  return {
    clubs: pages.flatMap((p) => p.clubs),
    matches: pages.flatMap((p) => p.matches),
    chances: pages.flatMap((p) => p.chances),
    results: new Map(pages.flatMap((p) => (p.result ? [p.result] : []))),
    settled: new Map(pages.flatMap((p) => p.settled)),
    // The leagues whose season is settled (src/lib/indexPolicy.ts: seasonSettled), by slug.
    seasonsOver: new Set(pages.flatMap((p, i) => (p.seasonOver ? [leagues[i]!.slug] : []))),
  };
}

/**
 * When each league's results last changed (lastResultAt), by its slug: what
 * clubAndMatchPaths' `results` holds, without working out any page's path. A
 * league whose data can't load is left out.
 */
export async function latestResults(now = Date.now(), leagues: readonly LeagueConfig[] = LEAGUES.filter(hasClubPages)): Promise<Map<string, Date | undefined>> {
  const results = await Promise.all(
    leagues.map((league) =>
      getLeagueData(league).then(
        (data) => [[league.slug, lastResultAt(allGames(data), now)] as const],
        () => [],
      ),
    ),
  );
  return new Map(results.flat());
}
