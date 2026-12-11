import { getLeagueBySlug, LEAGUES, type LeagueConfig, type SiteLocale, type ZoneKind } from "../config/leagues.ts";
import type { CupConfig } from "../config/cups.ts";
import type { Team } from "../engine/types.ts";
import { clubChancePath, snapshotOpen, snapshotOutcomes } from "./chancePages.ts";
import { featuredChances, type ClubOutlook, type HeadlineChance, type LeagueOutlook } from "./clubOutlook.ts";
import { hasClubPages } from "./clubs.ts";
import { CLUB_CHANCE_PAGES_INDEXED, clubPageIndexed, matchPageIndexed, seasonSettled } from "./indexPolicy.ts";
import { listOf, ordinal, percent } from "./clubText.ts";
import { getLeagueBase, getLeagueData, noDataCache, type LeagueData } from "./leagueData.ts";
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
 * the page without that game for a day (#273): the page is then kept an hour instead (retrySoon). A fixed-tie cup's
 * draw that isn't cached is read and kept once instead (readCupDraw, #275), and so is a continental competition's
 * data, once an hour at most on a server (readContinental, #285): a continental competition that is kept no longer
 * sends the page back every hour, and one that is filled shows its games at once. What each competition gave is noted
 * in the page's cache-reads line ("other").
 *
 * A kept draw past its keep time is the other way to miss one (#275, #279). A cache-only read of a stale entry gets
 * the stale copy: Next refreshes it in the background, and that refresh, run cache-only too, is refused (its ESPN
 * request throws NotCached, which Next only logs). With nothing else reading the draw at runtime (uat: no refresh job,
 * and each deployment's cup page is served as built), the club pages would keep it for ever: a draw kept before the
 * Derby of the Americas has no result for it, so no Challenger Cup, and nothing for awaitsFixedTie either. So a draw
 * found behind the clock for the club (keptCopyBehind: its own game is over and has no result), or unable to place a
 * tie its results decided, is marked on this server (behindDraws), and for the next hour the club pages rendered here
 * read it as the cup's own page does: a fresh entry is returned as it is (nothing fetched), a stale one is refreshed
 * in the background, as any page read of it would be, until a read finds it up to date for its club ("behind",
 * "refresh" in the line). Not in the same render: Next starts one refresh of an entry per render, and the cache-only
 * read has already started (and lost) it.
 */
export async function clubOtherGames(
  league: LeagueConfig,
  data: LeagueData,
  team: Pick<Team, "id">,
  now = Date.now(),
  readers: OtherReaders = {},
): Promise<CompetitionGame[]> {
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
        readCupDraw(cup, build, now, readers.draw).then(({ draw, filled, refreshed }) => {
          const found = cupGames(team.id, cup, draw, now);
          note(filled ? "fill" : "hit", found.length ? `${cup.code}(${found.length})` : cup.code);
          if (refreshed) note("refresh", cup.code);
          const waits = awaitsFixedTie(team.id, cup, draw);
          if (waits) note("wait", cup.code);
          const behind = keptCopyBehind(team.id, draw.real.flatMap((tie) => tie.legs), now);
          if (behind) note("behind", cup.code);
          if ((waits || behind) && !build) {
            retry = true;
            behindDraws.mark(cup.code, now);
          } else if (refreshed) behindDraws.clear(cup.code);
          return found;
        }, missed(cup.code, hasFixedTies(cup))),
      ),
    ...(sample
      ? []
      : continental.map((c) =>
          readContinental(c, build, now, readers.league).then(({ data: d, filled }) => {
            if (sharesEspnIds(d) !== "espn") {
              note("ids", c.code);
              return [];
            }
            const found = continentalGames(team.id, c, d, now);
            note(filled ? "fill" : "hit", found.length ? `${c.code}(${found.length})` : c.code);
            return found;
          }, missed(c.code, true)),
        )),
  ]);
  // In a fixed order (reads finish in any order): what was read, filled, waiting, missed, failed or not ESPN's.
  const order = ["hit", "fill", "refresh", "wait", "behind", "miss", "fail", "ids"];
  const parts = order.flatMap((what) => (outcome.has(what) ? [`${what}=${[...outcome.get(what)!].sort().join("+")}`] : []));
  noteReads("other", parts.join(";") || "none");
  if (retry && !build) await retrySoon();
  return games.flat();
}

/**
 * How clubOtherGames reads each competition: a cup's draw (getCupDraw) and a continental competition's data
 * (getLeagueBase), through the data cache. The tests stand in for both, to tell a kept entry from one that isn't.
 */
export interface OtherReaders {
  draw?: (cup: CupConfig) => ReturnType<typeof getCupDraw>;
  league?: (league: LeagueConfig) => Promise<LeagueData>;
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
 * stale draw is read as kept, unless a club page on this server found it behind the clock within the hour
 * (behindDraws): it is then read as the cup's own page reads it, so Next refreshes it if it's stale (#279). Every
 * other cup stays cache-only.
 */
async function readCupDraw(
  cup: CupConfig,
  build: boolean,
  now: number,
  readDraw: (cup: CupConfig) => ReturnType<typeof getCupDraw> = getCupDraw,
): Promise<{ draw: Awaited<ReturnType<typeof getCupDraw>>; filled: boolean; refreshed: boolean }> {
  const read = () => readDraw(cup);
  const refreshed = !build && behindDraws.due(cup.code, now);
  try {
    return { draw: await readFor(build, read, refreshed), filled: false, refreshed };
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
  return { draw: await fill, filled: true, refreshed: false };
}

/**
 * A continental competition's data as a club page reads it (#285): cache-only, untracked. When it isn't kept, it's read
 * and kept once on this server (one download of its season, shared by the club pages rendering at once), and not again
 * for an hour (continentalFills), whatever came of it: a page that still misses it is then kept an hour
 * (CLUB_RETRY_SECONDS) and tries again. The refresh job keeps it too (refreshContinental in refreshRun.ts), so on
 * footsimu.com a page rarely misses it (after a deployment, before the job's next run); uat has no refresh job, so
 * there the first club page to need it keeps it. Read without the stored xG (getLeagueBase): a club's games need the
 * fixtures alone, so the xG's entry isn't one more read that can miss.
 */
async function readContinental(
  league: LeagueConfig,
  build: boolean,
  now: number,
  readLeague: (league: LeagueConfig) => Promise<LeagueData> = getLeagueBase,
): Promise<{ data: LeagueData; filled: boolean }> {
  const read = () => readLeague(league);
  try {
    return { data: await readFor(build, read), filled: false };
  } catch (error) {
    if (!isNotCached(error)) throw error;
    const fill = continentalFills.take(league.code, now, () => readFor(build, read, true));
    if (!fill) throw error;
    return { data: await fill, filled: true };
  }
}

/**
 * One fill per competition per hour on this server (#285): the first page to miss a competition starts its fill, the
 * pages rendering while it runs share it, and once it's over (kept, or failed) none starts another until an hour
 * after it began. This server's memory only.
 */
export class FillOncePerHour<T> {
  private readonly started = new Map<string, { at: number; fill: Promise<T>; over: boolean }>();
  private readonly everyMs: number;
  constructor(everyMs = CLUB_RETRY_SECONDS * 1000) {
    this.everyMs = everyMs;
  }
  /** The fill under way, a new one (start), or undefined when one began within the hour and is over. */
  take(code: string, now: number, start: () => Promise<T>): Promise<T> | undefined {
    const known = this.started.get(code);
    if (known && now < known.at + this.everyMs) return known.over ? undefined : known.fill;
    const entry = { at: now, fill: start(), over: false };
    this.started.set(code, entry);
    const over = () => {
      entry.over = true;
    };
    entry.fill.then(over, over);
    return entry.fill;
  }
}

const continentalFills = new FillOncePerHour<LeagueData>();

/**
 * The cups whose kept draw a club page rendered on this server found behind (clubOtherGames, #279), each until an hour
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
