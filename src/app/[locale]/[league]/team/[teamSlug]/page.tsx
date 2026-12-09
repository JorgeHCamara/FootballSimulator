import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Fragment } from "react";
import { notFound } from "next/navigation";
import { AdSlot } from "../../../../../components/AdSlot.ts";
import { ClientMessages } from "../../../../../components/ClientMessages.tsx";
import { ClubFixtureRows, type ClubFixtureRow, type FixtureOpponent } from "../../../../../components/ClubFixtureRows.tsx";
import { Flag } from "../../../../../components/Flag.tsx";
import { Icon, type IconName } from "../../../../../components/Icon.tsx";
import { JsonLd } from "../../../../../components/JsonLd.tsx";
import { ShareCardBlock } from "../../../../../components/ShareCardBlock.tsx";
import { ShareMenu } from "../../../../../components/ShareMenu.tsx";
import { TeamBadge } from "../../../../../components/TeamBadge.tsx";
import { zoneHex, ZONE_STYLES } from "../../../../../components/zones.ts";
import type { SiteLocale, ZoneKind } from "../../../../../config/leagues.ts";
import type { FormResult, Team, TeamId } from "../../../../../engine/types.ts";
import { SHARE_MENU_SCOPE } from "../../../../../i18n/clientMessages.ts";
import { Link } from "../../../../../i18n/navigation.ts";
import { IntentLink } from "../../../../../components/IntentLink.tsx";
import { mustWinGames, toughestGames, type ClubFixture } from "../../../../../lib/clubOutlook.ts";
import { clubChancePath, OUTCOMES, outcomeChance } from "../../../../../lib/chancePages.ts";
import { outcomeKey } from "../../../../../lib/chanceText.ts";
import { clubDescription, clubHeading, clubStanding, clubSubtitle, loadClub } from "../../../../../lib/clubPage.ts";
import { listOf, ordinal, percent, placeRange } from "../../../../../lib/clubText.ts";
import { inIndexWindow, matchPath, matchSlug } from "../../../../../lib/matches.ts";
import { clubPageIndexed, matchLinkRel, matchPageIndexed } from "../../../../../lib/indexPolicy.ts";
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
  const [t, tz, seo, chancesT, oddsT, countryT] = await Promise.all([
    getTranslations("Club"),
    getTranslations("Zones"),
    getTranslations("Seo"),
    getTranslations("Chances"),
    getTranslations("Odds"),
    getTranslations("Countries"),
  ]);
  const { league, data, outlook, club, team, season } = loaded;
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
  const maxShare = Math.max(0.0001, ...club.distribution);
  const dateFormat = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" });
  // Phones: "8/11" (day first, also in English), which fits on one line.
  const shortDate = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { day: "numeric", month: "numeric", timeZone: "UTC" });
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

  const venue = (f: ClubFixture) => (
    <span
      className={f.home ? "venue-home" : "venue-away"}
      title={t(f.home ? "home" : "away")}
    >
      <span aria-hidden>{t(f.home ? "homeShort" : "awayShort")}</span>
      <span className="sr-only">{t(f.home ? "home" : "away")}</span>
    </span>
  );
  const opponent = (f: ClubFixture) => {
    const other = teams.get(f.opponentId);
    if (!other) return null;
    const name = (
      <>
        <TeamBadge team={other} size={20} />
        <span className="truncate font-medium">{other.shortName}</span>
      </>
    );
    return other.page ? (
      <IntentLink href={other.page} className="opp-link">
        {name}
      </IntentLink>
    ) : (
      <span className="flex min-w-0 items-center gap-2">{name}</span>
    );
  };
  // The next game's own preview page (odds, likely scores, what each result means), when it is inside the window search
  // engines are pointed at; the other games are plain text.
  const preview = (f: ClubFixture) => {
    if (f.fixture.id !== nextGameId || !inIndexWindow(f.fixture.utcDate)) return undefined;
    const slug = matchSlug(league, f.fixture, teams.get(f.fixture.homeId), teams.get(f.fixture.awayId));
    return slug ? matchPath(league, slug) : undefined;
  };
  const withPreview = (f: ClubFixture, content: React.ReactNode, className = "") => {
    const href = preview(f);
    return href ? (
      <IntentLink href={href} rel={matchLinkRel(f.fixture.utcDate)} className={`hover:underline ${className}`} data-testid="club-match-link">
        {content}
      </IntentLink>
    ) : (
      <span className={className}>{content}</span>
    );
  };
  // The fixtures' rows as ClubFixtureRows draws them: each opponent once, each row its text and widths.
  const fixtureRows = (fixtures: readonly ClubFixture[]) => {
    const opponents: FixtureOpponent[] = [];
    const index = new Map<TeamId, number>();
    const rows = fixtures.map((f): ClubFixtureRow => {
      let i = index.get(f.opponentId);
      const other = teams.get(f.opponentId);
      if (i === undefined) {
        i = other ? opponents.push({ id: other.id, shortName: other.shortName, tla: other.tla, ...(other.crest ? { crest: other.crest } : {}), ...(other.page ? { page: other.page } : {}) }) - 1 : -1;
        index.set(f.opponentId, i);
      }
      const date = new Date(f.fixture.utcDate);
      return [f.fixture.id, shortDate.format(date), dateFormat.format(date), preview(f) ?? "", f.home ? 1 : 0, i, pct(f.win), pct(f.draw), pct(f.loss), barWidth(f.win), barWidth(f.draw), barWidth(f.loss), t("oddsLabel", { win: pct(f.win), draw: pct(f.draw), loss: pct(f.loss) })];
    });
    // The games whose pages are indexable keep a plain link; the rest are nofollow (matchLinkRel, in the row's own link).
    const indexed = fixtures.filter((f) => preview(f) && matchPageIndexed(f.fixture.utcDate)).map((f) => f.fixture.id);
    return { rows, opponents, indexed };
  };
  const keyGame = (f: ClubFixture) => (
    <li key={f.fixture.id} className="flex items-center gap-3 py-2">
      {venue(f)}
      <div className="min-w-0 flex-1">
        {opponent(f)}
        <p className="mt-0.5 text-xs text-zinc-500">
          {withPreview(f, dateFormat.format(new Date(f.fixture.utcDate)))} · {t("opponentPosition", { position: ordinal(f.opponentPosition, lang) })}
        </p>
      </div>
      <span className="win-pct">{t("winChance", { pct: pct(f.win) })}</span>
    </li>
  );

  const page = (
    <div className="space-y-6" data-testid="club-page">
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

      <nav aria-label={seo("breadcrumb")} className="flex min-w-0 items-center text-xs text-zinc-500">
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

      <header className="space-y-4">
        <Link
          href={leaguePath}
          className="inline-flex items-center gap-2 rounded-full bg-pitch-50 px-3 py-1 text-xs font-bold uppercase tracking-wide text-pitch-700 hover:bg-pitch-100 dark:bg-pitch-900/40 dark:text-pitch-100"
        >
          <Flag code={league.flag} width={18} />
          {league.name} {season}
        </Link>
        <div className="flex items-start gap-3 sm:items-center">
          <span className="mt-0.5 shrink-0 sm:mt-0">
            <TeamBadge team={team} size={40} />
          </span>
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-extrabold tracking-tight sm:text-3xl">{team.name}</h1>
            <p className="mt-0.5 text-sm font-medium text-zinc-600 dark:text-zinc-400" data-testid="club-subtitle">
              {clubSubtitle(loaded, lang, t as never, tz as never)}
            </p>
          </div>
        </div>
        <p className="max-w-3xl text-sm leading-relaxed text-zinc-700 dark:text-zinc-300" data-testid="club-summary">
          {summary}
        </p>

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="club-stats">
          <div className={card}>
            <dt className="text-xs font-medium text-zinc-500">{t("position")}</dt>
            <dd className="mt-1 text-2xl font-extrabold tabular-nums">{position}</dd>
            <dd className="truncate text-xs text-zinc-500">{tableName}</dd>
          </div>
          <div className={card}>
            <dt className="text-xs font-medium text-zinc-500">{t("points")}</dt>
            <dd className="mt-1 text-2xl font-extrabold tabular-nums">{row.points}</dd>
          </div>
          <div className={card}>
            <dt className="text-xs font-medium text-zinc-500">{t("played")}</dt>
            <dd className="mt-1 text-2xl font-extrabold tabular-nums">{row.played}</dd>
            <dd className="text-xs tabular-nums text-zinc-500">
              {row.won}-{row.drawn}-{row.lost}
            </dd>
          </div>
          <div className={card}>
            <dt className="text-xs font-medium text-zinc-500">{t("form")}</dt>
            <dd className="mt-2 flex gap-1" data-testid="club-form">
              {row.form.length === 0 ? (
                <span className="text-sm text-zinc-500">{t("formEmpty")}</span>
              ) : (
                row.form.map((result, i) => (
                  <span key={i} className={FORM[result].className} data-result={result}>
                    <Icon name={FORM[result].icon} size={14} strokeWidth={3} title={t(`formResult.${result}`)} />
                  </span>
                ))
              )}
            </dd>
          </div>
        </dl>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Link
            href={leaguePath}
            className="flex h-11 items-center justify-center gap-2 rounded-lg bg-pitch-600 px-4 text-sm font-semibold text-white hover:bg-pitch-700"
            data-testid="club-simulate"
          >
            <Icon name="dices" size={18} />
            {t("simulate", { club: team.shortName })}
          </Link>
          <div className="hidden sm:block">
            <ShareMenu {...shareProps} variant="inline" />
          </div>
          <div className="sm:hidden">
            <ShareMenu {...shareProps} variant="bar" />
          </div>
        </div>
      </header>

      <section className="space-y-3" data-testid="club-chances">
        <h2 className="sec-h">{t("chancesTitle")}</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {club.zones.map((zone) => (
            <div key={zone.kind} className={card} data-zone={zone.kind}>
              <div className="flex items-start gap-2">
                <span className={`mt-px h-3 w-3 shrink-0 rounded-sm ${ZONE_STYLES[zone.kind].dot}`} />
                <span className="text-xs font-semibold leading-tight">{tz(zone.kind)}</span>
              </div>
              <p className="stat-n">{pct(zone.chance)}</p>
              {zone.ranges.length > 0 && <p className="text-xs text-zinc-500">{zone.ranges.map(([from, to]) => placeRange(from, to, lang)).join(", ")}</p>}
              <div className="chance-track">
                <div className="h-full rounded-full" style={{ width: barWidth(zone.chance), background: zoneHex(zone.kind) }} />
              </div>
            </div>
          ))}
          {club.playoff && (
            // The play-off after the table: how often it wins it (promotion, the MLS Cup…) and reaches the final.
            <div className={card} data-testid="club-playoff" data-kind={club.playoff.kind}>
              <div className="flex items-start gap-2 text-xs font-semibold">
                <Icon name="trophy" size={14} className="mt-px shrink-0 text-zinc-500" />
                <span className="leading-tight">{t(`playoff.${club.playoff.kind}`, { name: club.playoff.name ?? "" })}</span>
              </div>
              <p className="stat-n">{pct(club.playoff.win)}</p>
              <p className="text-xs text-zinc-500">{t("playoff.final", { pct: pct(club.playoff.final) })}</p>
              {club.playoff.promoted !== undefined && (
                <p className="text-xs text-zinc-500" data-testid="club-promoted">
                  {t("playoff.promoted", { pct: pct(club.playoff.promoted) })}
                </p>
              )}
              <div className="chance-track">
                <div className="h-full rounded-full bg-pitch-600" style={{ width: barWidth(club.playoff.win) }} />
              </div>
            </div>
          )}
          <div className={card}>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Icon name="target" size={14} className="shrink-0 text-zinc-500" />
              <span className="leading-tight">{t("likeliest")}</span>
            </div>
            {/* The shortest run of places it ends in at least 75% of the time ("6th–9th"), and that chance. */}
            <p className="mt-2 whitespace-nowrap text-xl font-extrabold tabular-nums sm:text-2xl" data-testid="club-likely-finish">
              {placeRange(club.likelyRange.from, club.likelyRange.to, lang)}
            </p>
            <p className="text-xs text-zinc-500">{pct(club.likelyRange.chance)}</p>
          </div>
          <div className={card}>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Icon name="chart-column" size={14} className="shrink-0 text-zinc-500" />
              <span className="leading-tight">{t("averagePoints")}</span>
            </div>
            <p className="stat-n">{Math.round(club.averagePoints)}</p>
          </div>
        </div>
        <p className="text-xs text-zinc-500">{t("chancesNote", { count })}</p>
        {/* Each headline chance on its own page (the race around the club, an FAQ). */}
        {chanceLinks.length > 0 && (
          <ul className="flex flex-wrap gap-2" data-testid="club-chance-links">
            {chanceLinks.map((c) => (
              <li key={c.outcome}>
                <IntentLink href={clubChancePath(team.page!, c.outcome)} className="chip-link">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: zoneHex(c.zone) }} />
                  {chancesT("chip", { Topic: chancesT(`Topic.${c.key}`, { name: c.name }), topic: chancesT(`topic.${c.key}`, { name: c.name }) })}
                  <Icon name="chevron-right" size={16} className="shrink-0 text-zinc-400" />
                </IntentLink>
              </li>
            ))}
          </ul>
        )}
        {/* The club's card, as it's shared: one tap to share it or its link. */}
        <ShareCardBlock
          title={t("shareCardTitle", { club: team.shortName })}
          body={t("shareCardBody")}
          alt={t("shareCardAlt", { club: team.name })}
          share={shareProps}
          testId="club-share-card"
        />
      </section>

      {honours && (
        <section className="space-y-3" data-testid="club-honours">
          <h2 className="sec-h flex items-center gap-2">
            <Icon name="trophy" size={18} className="shrink-0 text-amber-500" />
            {t("honours.title")}
          </h2>
          <div className={`${card} space-y-3`}>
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
                        {h.includes && <span className="block text-xs font-normal text-zinc-500" data-testid="club-honours-includes">{h.includes}</span>}
                      </th>
                      <td className="px-1 py-2 text-right font-bold tabular-nums">{h.titles}</td>
                      <td className="px-1 py-2 text-right tabular-nums">{h.runnerUps ?? "-"}</td>
                      <td className="py-2 pl-1 text-right tabular-nums">{h.thirds ?? "-"}</td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {trend && (
        <section className="space-y-3" data-testid="club-trend">
          <h2 id="club-trend-h" className="sec-h">{t("trendTitle", { club: team.shortName })}</h2>
          <div className={card}>
            <svg
              viewBox={`0 0 ${TREND_W} ${TREND_H}`}
              preserveAspectRatio="none"
              className="h-32 w-full sm:h-40"
              role="img"
              aria-labelledby="club-trend-h club-trend-legend"
            >
              {/* 0% and 100%: where the lines can go. */}
              <path d={`M0 ${trendY(0)}H${TREND_W}M0 ${trendY(1)}H${TREND_W}`} className="trend-grid" vectorEffect="non-scaling-stroke" />
              {trend.map((l) => (
                <polyline
                  key={l.zone}
                  points={l.points.map((p) => `${Math.round(trendX(p.round))},${Math.round(trendY(p.chance))}`).join(" ")}
                  fill="none"
                  stroke={zoneHex(l.zone)}
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
            <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
              <span>{roundName(trendRounds[0]!)}</span>
              <span>{roundName(trendRounds.at(-1)!)}</span>
            </div>
            <ul id="club-trend-legend" className="trend-legend">
              {trend.map((l) => (
                <li key={l.zone}>
                  <i style={{ background: zoneHex(l.zone) }} />
                  <b>{legendName(l)}</b>
                  {pct(l.points.at(-1)!.chance)}
                </li>
              ))}
            </ul>
            {swingText && (
              <p className="mt-3 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300" data-testid="club-swing">
                {swingText}
              </p>
            )}
            <p className="mt-2 text-xs text-zinc-500">{t("trendNote", { count })}</p>
          </div>
        </section>
      )}

      <section className="space-y-3" data-testid="club-distribution">
        <h2 className="sec-h">{t("distributionTitle")}</h2>
        <div className={card}>
          <div className="flex h-36 items-end gap-px sm:gap-1" role="img" aria-label={t("distributionNote", { club: team.shortName })}>
            {club.distribution.map((share, i) => {
              const kind = zoneAt(i + 1);
              return (
                <div key={i} className="dist-col" title={`${ordinal(i + 1, lang)}: ${pct(share)}`}>
                  {share >= 0.05 && <span className="dist-pct">{pct(share)}</span>}
                  <div
                    className={kind ? "dist-bar" : "dist-bar dist-bar-plain"}
                    style={{ height: barWidth(Math.max(share > 0 ? 0.02 : 0, share / maxShare)), ...(kind ? { background: zoneHex(kind) } : {}) }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex gap-px border-t border-zinc-200 pt-1 sm:gap-1 dark:border-zinc-700">
            {club.distribution.map((_, i) => (
              <span key={i} className={club.distribution.length > 20 && (i + 1) % 5 !== 0 && i !== 0 ? "dist-n dist-n-sparse" : "dist-n"}>
                {i + 1}
              </span>
            ))}
          </div>
          <p className="mt-3 text-xs text-zinc-500">{t("distributionNote", { club: team.shortName })}</p>
        </div>
      </section>

      {/* A reserved ad placement, after the chances and finishing positions: nothing unless the slots are turned on (src/lib/adSlots.ts). */}
      <AdSlot kind="inContent" />

      {upcoming.length > 0 && (
        <section className="space-y-3" data-testid="club-next">
          <h2 className="sec-h">{t("nextTitle")}</h2>
          {/* Short classes (.next-list, src/app/globals.css): the club page stays within its budget. */}
          <ul className={`${card} next-list`}>
            {upcoming.map((f) => {
              const home = f.homeId === team.id;
              const other = teams.get(home ? f.awayId : f.homeId);
              const slug = matchSlug(league, f, teams.get(f.homeId), teams.get(f.awayId));
              return (
                <li key={f.id}>
                  <span className={home ? "venue-home" : "venue-away"} title={t(home ? "home" : "away")}>
                    <span aria-hidden>{t(home ? "homeShort" : "awayShort")}</span>
                    <span className="sr-only">{t(home ? "home" : "away")}</span>
                  </span>
                  <span className="text-zinc-500">{dateFormat.format(new Date(f.utcDate))}</span>
                  {other && (other.page ? <IntentLink href={other.page}>{other.name}</IntentLink> : <b>{other.name}</b>)}
                  {slug && f.id === nextGameId && (
                    <IntentLink href={matchPath(league, slug)} rel={matchLinkRel(f.utcDate)} className="pv">
                      {t("nextPreview")}
                    </IntentLink>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {club.fixtures.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="space-y-3" data-testid="club-toughest">
            <h2 className="sec-h">{t("toughestTitle")}</h2>
            <div className={card}>
              <p className="text-xs text-zinc-500">{t("toughestNote", { club: team.shortName })}</p>
              <ul className="mt-1 divide-y divide-zinc-200/70 dark:divide-zinc-800">{toughest.map(keyGame)}</ul>
            </div>
          </section>
          <section className="space-y-3" data-testid="club-must-win">
            <h2 className="sec-h">{t("mustWinTitle")}</h2>
            <div className={card}>
              <p className="text-xs text-zinc-500">{t("mustWinNote", { club: team.shortName })}</p>
              {mustWin.length ? (
                <ul className="mt-1 divide-y divide-zinc-200/70 dark:divide-zinc-800">{mustWin.map(keyGame)}</ul>
              ) : (
                <p className="mt-3 text-sm text-zinc-500">{t("mustWinEmpty")}</p>
              )}
            </div>
          </section>
        </div>
      )}

      <section className="space-y-3" data-testid="club-fixtures">
        <h2 className="sec-h">{t("fixturesTitle")}</h2>
        {club.fixtures.length === 0 ? (
          <p className="text-sm text-zinc-500">{t("fixturesEmpty")}</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex justify-end gap-3 border-b border-zinc-200 bg-zinc-100 px-3 py-1.5 text-[11px] font-semibold text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-300">
              <span className="flex w-28 justify-between sm:w-40">
                <span>{t("win")}</span>
                <span>{t("draw")}</span>
                <span>{t("loss")}</span>
              </span>
            </div>
            <ul className="divide-y divide-zinc-200/70 dark:divide-zinc-800">
              {/* The same rows, drawn by a client component from their text alone (a far smaller RSC payload). */}
              <ClubFixtureRows {...fixtureRows(club.fixtures)} labels={{ home: t("home"), away: t("away"), homeShort: t("homeShort"), awayShort: t("awayShort") }} />
            </ul>
          </div>
        )}
      </section>

      <section className="space-y-3" data-testid="club-others">
        <h2 className="sec-h">{t("otherClubs", { league: league.name })}</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {others.map((other) => (
            <li key={other.id}>
              <IntentLink
                href={other.page ?? leaguePath}
                className="club-tile"
              >
                <TeamBadge team={other} size={20} />
                <span className="truncate">{other.name}</span>
              </IntentLink>
            </li>
          ))}
        </ul>
      </section>

      {(relatedLinks.length > 0 || hasReport) && (
        <section className="space-y-3" data-testid="club-more">
          <h2 className="sec-h">{t("moreIn", { country: countryT.has(league.country as never) ? countryT(league.country as never) : league.country })}</h2>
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
  );
  return <ClientMessages scope={SHARE_MENU_SCOPE}>{page}</ClientMessages>;
}
