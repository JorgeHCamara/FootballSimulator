import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Fragment } from "react";
import { notFound } from "next/navigation";
import { AdSlot } from "../../../../../components/AdSlot.ts";
import { ClientMessages } from "../../../../../components/ClientMessages.tsx";
import { ClubFixtureRows, type ClubFixtureRow, type FixtureCompetition, type FixtureOpponent } from "../../../../../components/ClubFixtureRows.tsx";
import { ClubTabs } from "../../../../../components/ClubTabs.tsx";
import { ClubKeyGames, type KeyGameRow } from "../../../../../components/ClubKeyGames.tsx";
import { DistChart } from "../../../../../components/DistChart.tsx";
import { Flag } from "../../../../../components/Flag.tsx";
import { Icon, type IconName } from "../../../../../components/Icon.tsx";
import { JsonLd } from "../../../../../components/JsonLd.tsx";
import { ShareCardBlock } from "../../../../../components/ShareCardBlock.tsx";
import { ShareMenu } from "../../../../../components/ShareMenu.tsx";
import { TeamBadge } from "../../../../../components/TeamBadge.tsx";
import { zoneHex, ZONE_STYLES } from "../../../../../components/zones.ts";
import type { SiteLocale, ZoneKind } from "../../../../../config/leagues.ts";
import type { FormResult, Team, TeamId } from "../../../../../engine/types.ts";
import { CLUB_PAGE_SCOPE } from "../../../../../i18n/clientMessages.ts";
import { Link } from "../../../../../i18n/navigation.ts";
import { IntentLink } from "../../../../../components/IntentLink.tsx";
import { mustWinGames, toughestGames, type ClubFixture } from "../../../../../lib/clubOutlook.ts";
import { clubChancePath, OUTCOMES, outcomeChance } from "../../../../../lib/chancePages.ts";
import { outcomeKey } from "../../../../../lib/chanceText.ts";
import { clubCardChances, clubDescription, clubHeading, clubOtherGames, clubStanding, clubSubtitle, loadClub } from "../../../../../lib/clubPage.ts";
import { byKickoff, KIND_ORDER, type CompetitionGame } from "../../../../../lib/clubCompetitions.ts";
import { listOf, ordinal, percent, placeRange } from "../../../../../lib/clubText.ts";
import { inIndexWindow, matchPath, matchSlug } from "../../../../../lib/matches.ts";
import { chanceLinkRel, clubPageIndexed, matchLinkRel, matchPageIndexed } from "../../../../../lib/indexPolicy.ts";
import { HREFLANG, OG_LOCALE, SITE_NAME, SITE_URL, alternates } from "../../../../../lib/site.ts";
import { biggestSwing, clubTrend, nextGames } from "../../../../../lib/clubTrend.ts";
import { latestReportPath, readSnapshots, seasonReports } from "../../../../../lib/oddsReports.ts";
import { relatedCompetitions } from "../../../../../lib/competitionNow.ts";
import { COMPETITIONS, type CompetitionConfig } from "../../../../../config/competitions.ts";
import { reportReads } from "../../../../../lib/reportReads.ts";
import { honoursView } from "../../../../../lib/clubHonoursView.ts";
import { clubHonoursFor } from "../../../../../lib/clubHonoursData.ts";

/**
 * As the league page: rebuilt when the league's results change, else every six hours at most (see its revalidate).
 * Its own literal is the longest it may go (Next only takes a literal here): what it
 * reads sets the real clock, six hours (24 with choice A, src/lib/costChoices.ts: the
 * league's data and the outlook marker are kept that long, and a page follows the
 * shortest-lived entry it reads).
 */
export const revalidate = 86400;
/**
 * Room for a cold render (the league's data from ESPN, its conferences retried,
 * the shared outlook worked out) when many club pages are visited at once,
 * as the match pages have.
 */
export const maxDuration = 60;

type Params = Promise<{ locale: string; league: string; teamSlug: string }>;

/** Every club page is rendered on its first visit, then kept and refreshed (ISR): none at build time. */
export function generateStaticParams() {
  return [];
}

const langOf = (locale: string) => (["en", "pt", "es"].includes(locale) ? locale : "en") as SiteLocale;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, league: slug, teamSlug } = await params;
  const loaded = await loadClub(slug, teamSlug);
  if (!loaded) return {};
  const lang = langOf(locale);
  const [t, tz] = await Promise.all([getTranslations({ locale, namespace: "Club" }), getTranslations({ locale, namespace: "Zones" })]);
  const title = clubHeading(loaded, lang, t as never, tz as never);
  const description = clubDescription(loaded, lang, t as never, tz as never);
  const path = loaded.team.page!;
  return {
    title,
    description,
    alternates: alternates(locale, path),
    // Only the home leagues' clubs, while their season is on, are pointed at search engines (src/lib/indexPolicy.ts);
    // the rest load, noindex (a settled season's come back with the next season's data).
    ...(clubPageIndexed(loaded.league, loaded.data) ? {} : { robots: { index: false, follow: true } }),
    // The card comes from the opengraph-image and twitter-image files next to this page.
    openGraph: { type: "website", siteName: SITE_NAME, title, description, url: `/${locale}${path}`, locale: OG_LOCALE[locale] },
    twitter: { card: "summary_large_image", title, description },
  };
}

const FORM: Record<FormResult, { icon: IconName; className: string }> = {
  W: { icon: "check", className: "form-w" },
  D: { icon: "minus", className: "form-d" },
  L: { icon: "x", className: "form-l" },
};

/** A card (`.panel` in globals.css: one short class, repeated on every club page). */
const card = "panel";

/**
 * A share as a bar's width, to a ten-thousandth of a percent: far finer than a browser lays out (a 64th of a
 * pixel), so the bars are drawn exactly as before, without each float's 17 digits, dozens of times a page.
 */
const barWidth = (share: number) => `${Math.round(share * 1e6) / 1e4}%`;

export default async function ClubPage({ params }: { params: Params }) {
  const { locale, league: slug, teamSlug } = await params;
  setRequestLocale(locale);
  reportReads("club");
  const loaded = await loadClub(slug, teamSlug);
  if (!loaded) notFound();
  const lang = langOf(locale);
  const { league, data, outlook, club, team, season } = loaded;
  const [t, tz, seo, chancesT, oddsT, countryT, cupT, otherGames] = await Promise.all([
    getTranslations("Club"),
    getTranslations("Zones"),
    getTranslations("Seo"),
    getTranslations("Chances"),
    getTranslations("Odds"),
    getTranslations("Countries"),
    getTranslations("Cup"),
    // Its games in the other competitions it's in (#269): the kept data, read cache-only and untracked.
    clubOtherGames(league, data, team),
  ]);
  const teams = new Map<TeamId, Team>(data.teams.map((x) => [x.id, x]));
  const pct = (share: number) => percent(share, lang);
  const count = new Intl.NumberFormat(lang).format(outlook.iterations);
  const simulator = league.simulatorName[lang];
  const leaguePath = `/${league.slug}`;
  const pageUrl = `${SITE_URL}/${locale}${team.page}`;
  const { row } = club;
  // The club's honours: the league rows from the Past Winners files, then its cup and continental titles (static build data).
  const found = clubHonoursFor(league, team);
  const honours = found && honoursView(found, team.name, lang, t as never);
  const tableName = outlook.scope === "eachTable" && club.group ? club.group[lang] : outlook.scope === "annual" && league.annual ? league.annual.name[lang] : league.name;

  // The summary: where the club stands, its chances, its likeliest finish.
  const position = ordinal(row.position, lang);
  const summary = [
    clubStanding(loaded, lang, t as never),
    ...(!outlook.complete && club.headline.length
      ? [
          t("summaryChances", {
            club: team.shortName,
            count,
            clauses: listOf(
              club.headline.map((h) => t(`clause.${h.kind}`, { pct: pct(h.chance), zone: tz(h.zone), name: h.name ?? "" })),
              lang,
            ),
          }),
        ]
      : []),
    ...(!outlook.complete
      ? [t("summaryLikeliest", { range: placeRange(club.likelyRange.from, club.likelyRange.to, lang), pct: pct(club.likelyRange.chance), avgPoints: Math.round(club.averagePoints) })]
      : []),
  ].join(" ");

  const toughest = toughestGames(club.fixtures);
  const mustWin = mustWinGames(club.fixtures, row.position, toughest);
  const zoneAt = (p: number): ZoneKind | undefined => club.zones.find((z) => z.ranges.some(([from, to]) => p >= from && p <= to))?.kind;
  const dateFormat = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" });
  const shareProps = {
    path: `/${locale}${team.page}`,
    imagePath: `/${locale}${team.page}/opengraph-image`,
    title: t("shareTitle", { club: team.name, season: season }),
    text: t("shareText", { club: team.name, league: league.name, season: season }),
    league: league.code,
    imageName: `footsimu-${league.slug}-${teamSlug}.png`,
    content: "club",
  };
  const chanceLinks = team.page
    ? OUTCOMES.flatMap((o) => {
        const h = outcomeChance(club, o);
        return h ? [{ outcome: o, zone: h.zone, ...outcomeKey(o, h) }] : [];
      })
    : [];
  const others = data.teams.filter((x) => x.id !== team.id && outlook.clubs.has(x.id)).sort((a, b) => a.name.localeCompare(b.name, lang));

  // The season so far (issue #181), from the odds snapshots the reports read: the club's headline chances after each
  // round, and the round that moved its main chance most, with the game behind it. This season's only.
  const reports = seasonReports(await readSnapshots(league.code, { quiet: true }), data.seasonKey);
  const snapshots = reports?.seasonKey === data.seasonKey ? reports.snapshots : [];
  const trend = clubTrend(snapshots, team.id, club.headline);
  const swing = trend ? biggestSwing(trend, snapshots, team.id, data.fixtures) : undefined;
  const roundName = (n: number) => oddsT("round", { n });
  // MLS's 1st–7th ("playoffs" zone): straight into Round One, not "the play-offs" (a wild card plays them too, issue #181).
  const direct = (line: { zone: ZoneKind }) => line.zone === "playoffs";
  const chanceName = (line: { kind: string; zone: ZoneKind; name?: string }) => t("swingChance", { kind: direct(line) ? "direct" : line.kind, zone: tz(line.zone), name: line.name ?? "" });
  const legendName = (line: { kind: string; zone: ZoneKind; name?: string }) => (direct(line) ? tz(line.zone) : t("trendLegend", { kind: line.kind, zone: tz(line.zone), name: line.name ?? "" }));
  const swingText = swing
    ? swing.game
      ? t("swingGame", {
          round: roundName(swing.round),
          result: swing.game.result,
          score: `${swing.game.goalsFor}–${swing.game.goalsAgainst}`,
          venue: swing.game.home ? "home" : "away",
          opponent: teams.get(swing.game.opponentId)?.name ?? "",
          direction: swing.to > swing.from ? "up" : "down",
          chance: chanceName(swing.line),
          from: pct(swing.from),
          to: pct(swing.to),
        })
      : t("swingIdle", { round: roundName(swing.round), direction: swing.to > swing.from ? "up" : "down", chance: chanceName(swing.line), from: pct(swing.from), to: pct(swing.to) })
    : undefined;
  // The chart's frame: rounds along, 0–100% up (a small margin so a 0% or 100% line shows).
  const TREND_W = 600;
  const TREND_H = 160;
  const trendRounds = trend ? [...new Set(trend.flatMap((l) => l.points.map((p) => p.round)))].sort((a, b) => a - b) : [];
  const trendX = (round: number) => (trendRounds.length > 1 ? (trendRounds.indexOf(round) / (trendRounds.length - 1)) * TREND_W : 0);
  const trendY = (chance: number) => 6 + (1 - chance) * (TREND_H - 12);
  // The club's next three games, the first to its preview (out of search, linked all the same) and each opponent's page.
  const upcoming = nextGames(data.fixtures, team.id);
  // Only the next game links to its preview page (#225): the others' pages are noindex, so a club page doesn't lead crawlers to them.
  const nextGameId = upcoming[0]?.id;
  // Its country's other competitions on FootSimu and the continental ones its places lead to, and its league's latest report.
  const related = relatedCompetitions(league as never, COMPETITIONS as never) as { country: CompetitionConfig[]; continental: CompetitionConfig[] };
  const relatedLinks = [...related.country, ...related.continental];
  const hasReport = snapshots.length > 1;

  // The next game's own preview page (odds, likely scores, what each result means), when it is inside the window search
  // engines are pointed at; the other games are plain text.
  const preview = (f: ClubFixture) => {
    if (f.fixture.id !== nextGameId || !inIndexWindow(f.fixture.utcDate)) return undefined;
    const slug = matchSlug(league, f.fixture, teams.get(f.fixture.homeId), teams.get(f.fixture.awayId));
    return slug ? matchPath(league, slug) : undefined;
  };
  // The competitions of the Fixtures tab (#269): the league first, then those of the club's other games, cups before
  // continental ones before FIFA's (in the config's order within each).
  const otherCodes = [...new Map(otherGames.map((g) => [g.code, g])).values()].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  const competitions: FixtureCompetition[] = [[league.code, league.name], ...otherCodes.map((g): FixtureCompetition => [g.code, g.name])];
  const totalFixtures = club.fixtures.length + otherGames.length;
  const timeFormat = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
  const stageName = (g: CompetitionGame) =>
    !g.stage ? "" : "tie" in g.stage ? cupT(`tieName.${g.stage.tie}`) : "round" in g.stage ? cupT(`round.${g.stage.round}`) : t("stageMatchday", { n: g.stage.matchday });
  const tierOf = new Map<number, 1 | 2>([...toughest.map((f) => [f.fixture.id, 1] as const), ...mustWin.map((f) => [f.fixture.id, 2] as const)]);
  // The fixtures' rows as ClubFixtureRows draws them: each opponent once, each row its text and widths.
  const fixtureRows = (fixtures: readonly ClubFixture[], otherGames: readonly CompetitionGame[] = []) => {
    const opponents: FixtureOpponent[] = [];
    const index = new Map<TeamId, number>();
    const opponentIndex = (id: TeamId, other: Team | undefined) => {
      let i = index.get(id);
      if (i === undefined) {
        i = other ? opponents.push({ id: other.id, shortName: other.shortName, tla: other.tla, ...(other.crest ? { crest: other.crest } : {}), ...(other.page ? { page: other.page } : {}) }) - 1 : -1;
        index.set(id, i);
      }
      return i;
    };
    const league = fixtures.map((f) => ({
      utcDate: f.fixture.utcDate,
      row: (): ClubFixtureRow => {
        const i = opponentIndex(f.opponentId, teams.get(f.opponentId));
        const date = new Date(f.fixture.utcDate);
        return [f.fixture.id, dateFormat.format(date), preview(f) ?? "", f.home ? 1 : 0, i, pct(f.win), pct(f.draw), pct(f.loss), barWidth(f.win), barWidth(f.draw), barWidth(f.loss), t("oddsLabel", { win: pct(f.win), draw: pct(f.draw), loss: pct(f.loss) }), tierOf.get(f.fixture.id) ?? 0];
      },
    }));
    // The other competitions' games (#269): no odds, no picks; their competition, stage, kick-off and ground instead.
    const other = otherGames.map((g) => ({
      utcDate: g.fixture.utcDate,
      row: (): ClubFixtureRow => {
        const i = opponentIndex(g.opponent.id, teams.get(g.opponent.id) ?? g.opponent);
        const date = new Date(g.fixture.utcDate);
        const when = [t("kickoffUtc", { time: timeFormat.format(date) }), g.venue].filter(Boolean).join(" · ");
        const comp = competitions.findIndex((c) => c[0] === g.code);
        return [g.fixture.id, dateFormat.format(date), "", g.neutral ? 2 : g.home ? 1 : 0, i, "", "", "", "", "", "", "", 0, comp, stageName(g), when];
      },
    }));
    const rows = byKickoff(league, other).map((x) => x.row());
    // The games whose pages are indexable keep a plain link; the rest are nofollow (matchLinkRel, in the row's own link).
    const indexed = fixtures.filter((f) => preview(f) && matchPageIndexed(f.fixture.utcDate)).map((f) => f.fixture.id);
    return { rows, opponents, indexed };
  };
  // The key games, as ClubKeyGames draws them: each opponent once, each game its text and widths.
  const keyOpponents: FixtureOpponent[] = [];
  const keyIndex = new Map<TeamId, number>();
  const keyRow = (f: ClubFixture): KeyGameRow => {
    let i = keyIndex.get(f.opponentId);
    const other = teams.get(f.opponentId);
    if (i === undefined) {
      i = other ? keyOpponents.push({ id: other.id, shortName: other.shortName, tla: other.tla, ...(other.crest ? { crest: other.crest } : {}), ...(other.page ? { page: other.page } : {}) }) - 1 : -1;
      keyIndex.set(f.opponentId, i);
    }
    // Only the next game links to its preview page (#225).
    const slug = f.fixture.id === nextGameId ? matchSlug(league, f.fixture, teams.get(f.fixture.homeId), teams.get(f.fixture.awayId)) : undefined;
    return [
      f.fixture.id,
      dateFormat.format(new Date(f.fixture.utcDate)),
      slug ? matchPath(league, slug) : "",
      slug ? (matchLinkRel(f.fixture.utcDate) ?? "") : "",
      f.home ? 1 : 0,
      i,
      pct(f.win),
      pct(f.draw),
      pct(f.loss),
      barWidth(f.win),
      barWidth(f.draw),
      barWidth(f.loss),
      t("oddsLabel", { win: pct(f.win), draw: pct(f.draw), loss: pct(f.loss) }),
      t("opponentPosition", { position: ordinal(f.opponentPosition, lang) }),
    ];
  };
  const byId = new Map(club.fixtures.map((f) => [f.fixture.id, f]));
  const nextUp = upcoming.flatMap((f) => byId.get(f.id) ?? []);
  const keyGroups = [
    { label: `${t("nextTitle")} (${nextUp.length})`, note: t("nextNote", { club: team.shortName }), testId: "club-next", games: nextUp },
    { label: `${t("keyTough")} (${toughest.length})`, note: t("toughestNote", { club: team.shortName }), testId: "club-toughest", games: toughest },
    { label: `${t("keyMust")} (${mustWin.length})`, note: t("mustWinNote", { club: team.shortName }), testId: "club-must-win", games: mustWin },
  ]
    .filter((g) => g.games.length > 0)
    .map(({ games, ...g }) => ({ ...g, rows: games.map(keyRow) }));

  // The finishing positions, as DistChart draws them: each place's share (shown from 5%), bar height and zone colour.
  const maxShare = (places: number) => Math.max(0.0001, ...club.distribution.slice(0, places));
  const distChart = (places: number) => {
    const max = maxShare(places);
    const shares = club.distribution.slice(0, places);
    return (
      <DistChart
        label={t("distributionNote", { club: team.shortName })}
        places={shares.map((share, i) => {
          const kind = zoneAt(i + 1);
          return [share >= 0.05 ? pct(share) : "", barWidth(Math.max(share > 0 ? 0.02 : 0, share / max)), kind ? zoneHex(kind) : ""] as const;
        })}
        titles={shares.map((share, i) => t("placeShare", { place: ordinal(i + 1, lang), pct: pct(share) }))}
      />
    );
  };
  // The round-by-round chart: the overview's, and Projections' with a toggle per line (a checkbox each, .tg in globals.css).
  const trendChart = (id: string, toggles: boolean) =>
    trend && (
      <svg viewBox={`0 0 ${TREND_W} ${TREND_H}`} preserveAspectRatio="none" className="h-32 w-full sm:h-40" role="img" aria-labelledby={`${id}-h ${id}-legend`}>
        {/* 0% and 100%: where the lines can go. */}
        <path d={`M0 ${trendY(0)}H${TREND_W}M0 ${trendY(1)}H${TREND_W}`} className="trend-grid" vectorEffect="non-scaling-stroke" />
        {trend.map((l, i) => (
          <polyline
            key={l.zone}
            className={toggles ? `tl${i}` : undefined}
            points={l.points.map((p) => `${Math.round(trendX(p.round))},${Math.round(trendY(p.chance))}`).join(" ")}
            fill="none"
            stroke={zoneHex(l.zone)}
            strokeWidth={2.5}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
    );
  const trendRange = trend ? t("trendRange", { from: roundName(trendRounds[0]!), to: roundName(trendRounds.at(-1)!) }) : "";
  const swingBox = (testId: string) =>
    swingText && (
      <p className="swing" data-testid={testId}>
        <Icon name={swing!.to > swing!.from ? "trending-up" : "trending-down"} size={14} className="mt-0.5 shrink-0 text-amber-600" />
        <span>{swingText}</span>
      </p>
    );

  // The honours strip: the three competitions it has won most, and its last league title.
  const won = honours ? [...honours.rows].filter((h) => h.titles > 0).sort((a, b) => b.titles - a.titles).slice(0, 3) : [];
  const lastLeague = honours?.rows.find((h) => h.group === "league" && h.lastSeason)?.lastSeason;
  const lastAny = honours?.rows.find((h) => h.lastSeason)?.lastSeason;
  // The line under the name: its headline chances (as its card has them) and its average points.
  const heroLine = outlook.complete
    ? clubSubtitle(loaded, lang, t as never, tz as never)
    : [...clubCardChances(loaded, lang, t as never, tz as never).map((c) => `${c.label} ${c.value}`), t("heroAvg", { n: Math.round(club.averagePoints) })].join(" · ");

  const overview = (
    <>
      <div className="grid gap-4 lg:grid-cols-12">
        <section className={`${card} flex flex-col justify-between lg:col-span-5`} data-testid="club-chances">
          <div>
            <h2 className="h-card">{t("chancesTitle")}</h2>
            <p className="sub mb-3">{t("chancesSub", { count })}</p>
            <div className="space-y-2.5">
              {club.zones.map((zone, i) => (
                <div key={zone.kind} data-zone={zone.kind}>
                  <div className="zline">
                    <i className={ZONE_STYLES[zone.kind].dot} />
                    <span className="font-semibold">{tz(zone.kind)}</span>
                    {zone.ranges.length > 0 && <span className="text-zinc-500">({zone.ranges.map(([from, to]) => placeRange(from, to, lang)).join(", ")})</span>}
                    <span className="ml-auto font-bold tabular-nums">{pct(zone.chance)}</span>
                  </div>
                  <div className={i < 2 && zone.kind !== "relegation" ? "ztrack h-2.5" : "ztrack"}>
                    <div className="h-full rounded-full" style={{ width: barWidth(zone.chance), background: zoneHex(zone.kind) }} />
                  </div>
                </div>
              ))}
              {club.playoff && (
                // The play-off after the table: how often it wins it (promotion, the MLS Cup…) and reaches the final.
                <div data-testid="club-playoff" data-kind={club.playoff.kind}>
                  <div className="zline">
                    <Icon name="trophy" size={12} className="shrink-0 text-zinc-500" />
                    <span className="font-semibold">{t(`playoff.${club.playoff.kind}`, { name: club.playoff.name ?? "" })}</span>
                    <span className="ml-auto font-bold tabular-nums">{pct(club.playoff.win)}</span>
                  </div>
                  <div className="ztrack">
                    <div className="h-full rounded-full bg-pitch-600" style={{ width: barWidth(club.playoff.win) }} />
                  </div>
                  <p className="sub mt-1">
                    {t("playoff.final", { pct: pct(club.playoff.final) })}
                    {club.playoff.promoted !== undefined && <span data-testid="club-promoted"> · {t("playoff.promoted", { pct: pct(club.playoff.promoted) })}</span>}
                  </p>
                </div>
              )}
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-zinc-100 pt-3.5 dark:border-zinc-800">
            <div className="tile">
              <p className="sub flex items-center gap-1">
                <Icon name="target" size={12} className="text-pitch-600" />
                {t("likeliest")}
              </p>
              {/* The shortest run of places it ends in at least 75% of the time ("6th-9th"), and that chance. */}
              <p className="kpi-n">
                <span data-testid="club-likely-finish">{placeRange(club.likelyRange.from, club.likelyRange.to, lang)}</span> <span className="text-xs font-semibold text-pitch-600">({pct(club.likelyRange.chance)})</span>
              </p>
            </div>
            <div className="tile">
              <p className="sub flex items-center gap-1">
                <Icon name="chart-column" size={12} className="text-blue-600" />
                {t("averagePoints")}
              </p>
              <p className="kpi-n">{Math.round(club.averagePoints)}</p>
            </div>
          </div>
        </section>
        <section className={`${card} flex flex-col lg:col-span-7`} data-testid="club-distribution-top">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <h2 className="h-card">{t("distributionTitle")}</h2>
              <p className="sub">{t("distTop", { count, n: Math.min(8, club.distribution.length) })}</p>
            </div>
            {club.distribution.length > 8 && (
              <a href="#projections" className="lnk">
                {t("allPlaces", { n: club.distribution.length })}
                <Icon name="arrow-right" size={14} />
              </a>
            )}
          </div>
          <div className="mt-auto">{distChart(8)}</div>
          <ul className="sub mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-zinc-100 pt-2.5 dark:border-zinc-800">
            {club.zones
              .filter((z) => z.ranges.length > 0)
              .map((z) => (
                <li key={z.kind} className="inline-flex items-center gap-1">
                  <i className={`h-2.5 w-2.5 rounded-sm ${ZONE_STYLES[z.kind].dot}`} />
                  {z.ranges.map(([from, to]) => placeRange(from, to, lang)).join(", ")} ({pct(z.chance)})
                </li>
              ))}
          </ul>
          {/* Each headline chance on its own page (the race around the club, an FAQ). */}
          {chanceLinks.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1" data-testid="club-chance-links">
              {chanceLinks.map((c) => (
                <li key={c.outcome}>
                  <IntentLink href={clubChancePath(team.page!, c.outcome)} rel={chanceLinkRel()} className="lnk">
                    <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: zoneHex(c.zone) }} />
                    {chancesT("chip", { Topic: chancesT(`Topic.${c.key}`, { name: c.name }), topic: chancesT(`topic.${c.key}`, { name: c.name }) })}
                    <Icon name="chevron-right" size={14} />
                  </IntentLink>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {(keyGroups.length > 0 || trend) && (
        <div className="grid gap-4 lg:grid-cols-12">
          {keyGroups.length > 0 && (
            <div className={`${card} ${trend ? "lg:col-span-7" : "lg:col-span-12"}`} data-testid="club-key-games">
              <div className="mb-2 flex items-start justify-between gap-2">
                <h2 className="h-card">{t("keyGames")}</h2>
                {totalFixtures > 0 && (
                  <a href="#fixtures" className="lnk">
                    {t("allFixtures", { n: totalFixtures })}
                    <Icon name="arrow-right" size={14} />
                  </a>
                )}
              </div>
              <ClubKeyGames label={t("keyGames")} groups={keyGroups} opponents={keyOpponents} />
            </div>
          )}
          {trend && (
            <section className={`${card} ${keyGroups.length ? "lg:col-span-5" : "lg:col-span-12"}`} data-testid="club-trend">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <h2 id="club-trend-h" className="h-card">
                    {t("trendShort")}
                  </h2>
                  <p className="sub">{trendRange}</p>
                </div>
                <a href="#projections" className="lnk">
                  {t("expand")}
                  <Icon name="arrow-right" size={14} />
                </a>
              </div>
              {trendChart("club-trend", false)}
              <ul id="club-trend-legend" className="trend-legend">
                {trend.map((l) => (
                  <li key={l.zone}>
                    <i style={{ background: zoneHex(l.zone) }} />
                    <b>{legendName(l)}</b>
                    {pct(l.points.at(-1)!.chance)}
                  </li>
                ))}
              </ul>
              {swingBox("club-swing")}
            </section>
          )}
        </div>
      )}

      {honours && (
        <section className={`${card} flex flex-col justify-between gap-3 md:flex-row md:items-center`} data-testid="club-honours-strip">
          <div className="flex flex-wrap items-center gap-3 sm:gap-5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-yellow-100 text-yellow-600 dark:bg-yellow-900/40 dark:text-yellow-400">
                <Icon name="trophy" size={16} />
              </span>
              <div>
                <h2 className="text-xs font-bold">{t("honoursStrip")}</h2>
                {(lastLeague || lastAny) && <p className="sub">{lastLeague ? t("lastLeague", { season: lastLeague }) : t("lastAny", { season: lastAny! })}</p>}
              </div>
            </div>
            {won.length > 0 && (
              <ul className="flex flex-wrap items-center gap-2">
                {won.map((h) => (
                  <li key={h.slug} className="rounded-lg bg-zinc-100 px-2.5 py-1 text-xs font-semibold tabular-nums dark:bg-zinc-800">
                    {t("titlesX", { n: h.titles, name: h.name })}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <a href="#honours" className="lnk">
            {t("fullHonours", { n: others.length })}
            <Icon name="arrow-right" size={14} />
          </a>
        </section>
      )}

      {/* A reserved ad placement, after the overview's cards: nothing unless the slots are turned on (src/lib/adSlots.ts). */}
      <AdSlot kind="inContent" />
    </>
  );

  const fixturesTab = (
    <section data-testid="club-fixtures">
      <h2 className="sr-only">{t("fixturesTitle")}</h2>
      {totalFixtures === 0 ? (
        <p className="text-sm text-zinc-500">{t("fixturesEmpty")}</p>
      ) : (
        // The cards, drawn by a client component from their text alone (a far smaller RSC payload), with the planner and filters.
        <ClubFixtureRows
          {...fixtureRows(club.fixtures, otherGames)}
          club={team.shortName}
          points={row.points}
          {...(otherGames.length
            ? {
                competitions,
                self: { id: team.id, shortName: team.shortName, tla: team.tla, ...(team.crest ? { crest: team.crest } : {}) },
              }
            : {})}
        />
      )}
    </section>
  );

  const projections = (
    <>
      <div className="grid gap-4 lg:grid-cols-12">
        {trend && (
          <section className={`${card} trend-box lg:col-span-7`} data-testid="club-trend-full">
            <h2 id="club-trend-full-h" className="text-base font-bold">
              {t("trendTitle", { club: team.shortName })}
            </h2>
            <p className="sub mb-3">{trendRange}</p>
            <ul id="club-trend-full-legend" className="mb-3 flex flex-wrap gap-1.5">
              {trend.map((l, i) => (
                <li key={l.zone}>
                  <label className="chip tg">
                    <input type="checkbox" id={`tg${i}`} defaultChecked className="sr-only" />
                    <i className="h-2.5 w-2.5 rounded-sm" style={{ background: zoneHex(l.zone) }} />
                    {legendName(l)} {pct(l.points.at(-1)!.chance)}
                  </label>
                </li>
              ))}
            </ul>
            {trendChart("club-trend-full", true)}
            <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
              <span>{roundName(trendRounds[0]!)}</span>
              <span>{roundName(trendRounds.at(-1)!)}</span>
            </div>
            {swingBox("club-swing-full")}
            <p className="sub mt-2">{t("trendNote", { count })}</p>
          </section>
        )}
        <section className={`${card} ${trend ? "lg:col-span-5" : "lg:col-span-12"}`} data-testid="club-distribution">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">{t("distributionTitle")}</h2>
              <p className="sub">{t("distributionNote", { club: team.shortName })}</p>
            </div>
            <span className="text-xs font-bold tabular-nums">{t("likelyShort", { range: placeRange(club.likelyRange.from, club.likelyRange.to, lang), pct: pct(club.likelyRange.chance) })}</span>
          </div>
          {distChart(club.distribution.length)}
          <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {club.distribution.slice(0, 6).map((share, i) => (
              <li key={i} className="tile text-center">
                <p className="sub">{ordinal(i + 1, lang)}</p>
                <p className="kpi-n">{pct(share)}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {/* The club's card, as it's shared: one tap to share it or its link. */}
      <ShareCardBlock title={t("shareCardTitle", { club: team.shortName })} body={t("shareCardBody")} alt={t("shareCardAlt", { club: team.name })} share={shareProps} testId="club-share-card" />
    </>
  );

  const honoursTab = (
    <div className="grid gap-4 lg:grid-cols-12">
      {honours && (
        <section className={`${card} space-y-3 lg:col-span-7`} data-testid="club-honours">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Icon name="trophy" size={18} className="shrink-0 text-amber-500" />
            {t("honours.title")}
          </h2>
          <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300" data-testid="club-honours-lead">
            {honours.lead}
          </p>
          <table className="w-full text-sm" data-testid="club-honours-table">
            <caption className="sr-only">{t("honours.label")}</caption>
            <thead>
              <tr className="text-xs font-semibold text-zinc-500">
                <th scope="col" className="py-1 pr-2 text-left font-semibold">
                  {t("honours.competition")}
                </th>
                <th scope="col" className="w-16 px-1 py-1 text-right font-semibold">
                  {t("honours.titles")}
                </th>
                <th scope="col" className="w-20 px-1 py-1 text-right font-semibold">
                  {t("honours.runnerUp")}
                </th>
                <th scope="col" className="w-16 py-1 pl-1 text-right font-semibold">
                  {t("honours.third")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {honours.rows.map((h) => (
                <Fragment key={h.slug}>
                  {h.groupLabel && (
                    <tr data-testid="club-honours-group" data-group={h.group}>
                      <th scope="colgroup" colSpan={4} className="pb-1 pt-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500">
                        <Icon name={h.group === "league" ? "trophy" : h.group === "cup" ? "shield" : "globe"} size={14} className="mr-1 inline-block align-[-2px]" />
                        {h.groupLabel}
                      </th>
                    </tr>
                  )}
                  <tr data-testid="club-honours-row" data-league={h.slug} data-group={h.group}>
                    <th scope="row" className="py-2 pr-2 text-left font-medium">
                      {h.href ? (
                        <Link href={h.href} className="font-semibold text-pitch-700 hover:underline dark:text-pitch-100">
                          {h.name}
                        </Link>
                      ) : (
                        <span className="font-semibold">{h.name}</span>
                      )}
                      {h.last && <span className="block text-xs font-normal text-zinc-500">{h.last}</span>}
                      {h.includes && (
                        <span className="block text-xs font-normal text-zinc-500" data-testid="club-honours-includes">
                          {h.includes}
                        </span>
                      )}
                    </th>
                    <td className="px-1 py-2 text-right font-bold tabular-nums">{h.titles}</td>
                    <td className="px-1 py-2 text-right tabular-nums">{h.runnerUps ?? "-"}</td>
                    <td className="py-2 pl-1 text-right tabular-nums">{h.thirds ?? "-"}</td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <div className={`space-y-4 ${honours ? "lg:col-span-5" : "lg:col-span-12"}`}>
        <section className={card} data-testid="club-others">
          <h2 className="h-card">
            {t("otherClubs", { league: league.name })} ({others.length})
          </h2>
          <p className="sub mb-3">{t("otherClubsNote", { club: team.shortName })}</p>
          {/* Each to its page (for crawlers, a new tab); a plain click shows this club's games against it (ClubTabs). */}
          <ul className="flex flex-wrap gap-1.5">
            {others.map((other) => (
              <li key={other.id}>
                <IntentLink href={other.page ?? leaguePath} className="chip" data-vs={other.id}>
                  <TeamBadge team={other} size={16} />
                  {other.shortName}
                </IntentLink>
              </li>
            ))}
          </ul>
        </section>
        {(relatedLinks.length > 0 || hasReport) && (
          <section className={card} data-testid="club-more">
            <h2 className="h-card mb-3">{t("moreIn", { country: countryT.has(league.country as never) ? countryT(league.country as never) : league.country })}</h2>
            <ul className="now-links">
              {hasReport && (
                <li>
                  <IntentLink href={latestReportPath(league)}>{chancesT("latestReport")}</IntentLink>
                </li>
              )}
              {relatedLinks.map((c) => (
                <li key={c.code}>
                  <IntentLink href={`/${c.slug}`}>{c.name}</IntentLink>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );

  const page = (
    <div data-testid="club-page">
      <JsonLd
        data={[
          {
            "@type": "SportsTeam",
            name: team.name,
            alternateName: team.shortName !== team.name ? team.shortName : undefined,
            sport: "Soccer",
            url: pageUrl,
            ...(team.crest ? { logo: team.crest } : {}),
            memberOf: { "@type": "SportsOrganization", name: league.name, sport: "Soccer", url: `${SITE_URL}/${locale}${leaguePath}` },
            inLanguage: HREFLANG[locale],
            description: summary,
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: seo("breadcrumbHome"), item: `${SITE_URL}/${locale}` },
              { "@type": "ListItem", position: 2, name: simulator, item: `${SITE_URL}/${locale}${leaguePath}` },
              { "@type": "ListItem", position: 3, name: team.name, item: pageUrl },
            ],
          },
        ]}
      />
      {/* Without JavaScript, every tab's panel (and every key-games list), one under the other. */}
      <noscript dangerouslySetInnerHTML={{ __html: "<style>.ctab-off{display:block!important}.ctabs{display:none!important}</style>" }} />

      <header className="bleed -mt-6 border-b border-zinc-200 pb-4 pt-3 dark:border-zinc-800">
        <nav aria-label={seo("breadcrumb")} className="mb-3 flex min-w-0 items-center text-xs text-zinc-500">
          <Link href="/" className="shrink-0 hover:underline">
            {seo("breadcrumbHome")}
          </Link>
          <Icon name="chevron-right" size={12} className="mx-1 shrink-0" />
          <Link href={leaguePath} className="truncate hover:underline">
            {simulator}
          </Link>
          <Icon name="chevron-right" size={12} className="mx-1 shrink-0" />
          <span className="truncate">{team.name}</span>
        </nav>
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="shrink-0">
              <TeamBadge team={team} size={52} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h1 className="break-words text-xl font-extrabold tracking-tight sm:text-2xl">{team.name}</h1>
                <Link
                  href={leaguePath}
                  className="inline-flex items-center gap-1.5 rounded-full border border-pitch-100 bg-pitch-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-pitch-700 hover:bg-pitch-100 dark:border-pitch-900 dark:bg-pitch-900/40 dark:text-pitch-100"
                >
                  <Flag code={league.flag} width={16} />
                  {league.name} {season}
                </Link>
              </div>
              <p className="mt-0.5 text-xs text-zinc-500 sm:text-sm dark:text-zinc-400" data-testid="club-subtitle">
                {heroLine}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
            <dl className="kpi max-sm:w-full max-sm:justify-between" data-testid="club-stats">
              <div>
                <dt className="kpi-l">{t("kpiPos")}</dt>
                <dd className="kpi-n" title={tableName}>
                  {position}
                </dd>
              </div>
              <div>
                <dt className="kpi-l">{t("kpiPts")}</dt>
                <dd className="kpi-n">{row.points}</dd>
              </div>
              <div>
                <dt className="kpi-l">{t("played")}</dt>
                <dd className="kpi-n">
                  {row.played}{" "}
                  <span className="whitespace-nowrap text-[11px] font-medium text-zinc-400 max-sm:hidden">
                    ({row.won}-{row.drawn}-{row.lost})
                  </span>
                </dd>
              </div>
              <div>
                <dt className="kpi-l">{t("form")}</dt>
                <dd className="flex gap-1" data-testid="club-form">
                  {row.form.length === 0 ? (
                    <span className="text-xs text-zinc-500">{t("formEmpty")}</span>
                  ) : (
                    row.form.map((result, i) => (
                      <span key={i} className={`${FORM[result].className} size-5`} data-result={result}>
                        <Icon name={FORM[result].icon} size={12} strokeWidth={3} title={t(`formResult.${result}`)} />
                      </span>
                    ))
                  )}
                </dd>
              </div>
            </dl>
            <Link href={leaguePath} className="btn-g whitespace-nowrap max-sm:flex-1 sm:text-sm" data-testid="club-simulate">
              <Icon name="dices" size={16} />
              {t("heroSimulate")}
            </Link>
            <ShareMenu {...shareProps} variant="inline" />
          </div>
        </div>
        {/* Where the club stands and its chances, in words: in the HTML whole; two lines on phones until Read more (no script). */}
        <div className="mt-3">
          <input type="checkbox" id="sum-more" className="peer sr-only" />
          <p className="max-w-4xl text-sm leading-relaxed text-zinc-700 max-md:[.peer:not(:checked)~&]:line-clamp-2 dark:text-zinc-300" data-testid="club-summary">
            {summary}
          </p>
          <label htmlFor="sum-more" className="lnk cursor-pointer peer-checked:hidden md:hidden">
            {t("readMore")}
          </label>
        </div>
      </header>

      <ClubTabs count={totalFixtures} note={t("chancesNote", { count })}>
        {[overview, fixturesTab, projections, honoursTab]}
      </ClubTabs>
    </div>
  );
  return <ClientMessages scope={CLUB_PAGE_SCOPE}>{page}</ClientMessages>;
}
