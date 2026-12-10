import { getLeagueBySlug, LEAGUES, type LeagueConfig, type SiteLocale, type ZoneKind } from "../config/leagues.ts";
import type { CupConfig } from "../config/cups.ts";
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
import { awaitsFixedTie, continentalGames, cupGames, otherCompetitions, sharesEspnIds, type CompetitionGame } from "./clubCompetitions.ts";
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
 * the page without that game for a day (#273): the page is then kept an hour instead (retrySoon). A fixed-tie cup's
 * draw that isn't cached is read and kept once instead (readCupDraw, #275). What each competition gave is noted in
 * the page's cache-reads line ("other").
 */
export async function clubOtherGames(league: LeagueConfig, data: LeagueData, team: Pick<Team, "id">, now = Date.now()): Promise<CompetitionGame[]> {
  const ids = sharesEspnIds(data);
  if (!ids) {
    // Not "no games": the other competitions weren't read at all (#275).
    noteReads("other", `skipped:${data.provider ?? "no-provider"}:${data.source}`);
    return [];
  }
  const build = process.env.NEXT_PHASE === "phase-production-build";
  const { cups, continental } = otherCompetitions(league);
  const sample = ids === "sample";
  let retry = false;
  // Each competition's outcome, for the cache-reads line (#275): read (with its games), not cached, waiting for a
  // decided fixed tie, failed, or not numbered as ESPN numbers clubs.
  const outcome = new Map<string, string[]>();
  const note = (what: string, code: string) => outcome.set(what, [...(outcome.get(what) ?? []), code]);
  // A read that failed: not cached (cache-only), or failing (a fixed-tie cup's fill included: the page then comes back
  // sooner too, so a feed that was down doesn't keep its game off for a day).
  const missed =
    (code: string, retryOnFail = false) =>
    (error: unknown): CompetitionGame[] => {
      const cold = isNotCached(error);
      if (cold || retryOnFail) retry = true;
      note(cold ? "miss" : "fail", code);
      return [];
    };
  const games = await Promise.all([
    ...cups
      .filter((cup) => !sample || hasFixedTies(cup))
      .map((cup) =>
        readCupDraw(cup, build).then(({ draw, filled }) => {
          const found = cupGames(team.id, cup, draw, now);
          note(filled ? "fill" : "hit", found.length ? `${cup.code}(${found.length})` : cup.code);
          if (awaitsFixedTie(team.id, cup, draw)) {
            retry = true;
            note("wait", cup.code);
          }
          return found;
        }, missed(cup.code, hasFixedTies(cup))),
      ),
    ...(sample
      ? []
      : continental.map((c) =>
          readFor(build, () => getLeagueData(c)).then((d) => {
            if (sharesEspnIds(d) !== "espn") {
              note("ids", c.code);
              return [];
            }
            const found = continentalGames(team.id, c, d, now);
            note("hit", found.length ? `${c.code}(${found.length})` : c.code);
            return found;
          }, missed(c.code)),
        )),
  ]);
  // In a fixed order (reads finish in any order): what was read, filled, waiting, missed, failed or not ESPN's.
  const order = ["hit", "fill", "wait", "miss", "fail", "ids"];
  const parts = order.flatMap((what) => (outcome.has(what) ? [`${what}=${[...outcome.get(what)!].sort().join("+")}`] : []));
  noteReads("other", parts.join(";") || "none");
  if (retry && !build) await retrySoon();
  return games.flat();
}

const hasFixedTies = (cup: CupConfig) => cup.rounds.some((r) => r.fixedTies);

/** Fills of a fixed-tie cup's draw under way in this instance, by cup: club pages rendering at once share one. */
const filling = new Map<string, Promise<Awaited<ReturnType<typeof getCupDraw>>>>();

/**
 * A cup's draw as a club page reads it (#275): cache-only, like every other competition. Only a cup with fixed ties
 * (the FIFA Intercontinental Cup: a handful of games on a small board) is read and kept when it isn't cached, once,
 * the rule keptBerths follows for a cold cup draw (#216). On Vercel the draw the build reads isn't in the runtime's
 * data cache, and the cup's own page, served as built, doesn't read it again until its lifetime is over (an hour, a
 * day with the refresh job), so every club page of every league went without the Challenger Cup until then. A
 * stale draw is still read as kept (no refresh from a club page), and every other cup stays cache-only.
 */
async function readCupDraw(cup: CupConfig, build: boolean): Promise<{ draw: Awaited<ReturnType<typeof getCupDraw>>; filled: boolean }> {
  const read = () => getCupDraw(cup);
  try {
    return { draw: await readFor(build, read), filled: false };
  } catch (error) {
    if (!isNotCached(error) || !hasFixedTies(cup)) throw error;
  }
  let fill = filling.get(cup.code);
  if (!fill) {
    fill = readFor(build, read, true);
    filling.set(cup.code, fill);
    const done = () => filling.delete(cup.code);
    fill.then(done, done);
  }
  return { draw: await fill, filled: true };
}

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
