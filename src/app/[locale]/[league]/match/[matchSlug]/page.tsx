import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, permanentRedirect } from "next/navigation";
import { Flag } from "../../../../../components/Flag.tsx";
import { Icon, type IconName } from "../../../../../components/Icon.tsx";
import { JsonLd } from "../../../../../components/JsonLd.tsx";
import { LocalKickoff } from "../../../../../components/LocalKickoff.tsx";
import { kickoffText } from "../../../../../lib/kickoffText.ts";
import { MatchImpact } from "../../../../../components/MatchImpact.tsx";
import { MatchDice } from "../../../../../components/MatchDice.tsx";
import { TeamBadge } from "../../../../../components/TeamBadge.tsx";
import type { SiteLocale } from "../../../../../config/leagues.ts";
import type { FormResult, Team } from "../../../../../engine/types.ts";
import { Link } from "../../../../../i18n/navigation.ts";
import { IntentLink } from "../../../../../components/IntentLink.tsx";
import { ordinal, percent } from "../../../../../lib/clubText.ts";
import { loadMatchView, type MatchView } from "../../../../../lib/matchView.ts";
import { h1Names, matchVerdict, verdictValues } from "../../../../../lib/matchVerdict.ts";
import type { ClubCard } from "../../../../../lib/settledMatch.ts";
import { matchPageIndexed } from "../../../../../lib/indexPolicy.ts";
import { HREFLANG, OG_LOCALE, SITE_NAME, SITE_URL, alternates } from "../../../../../lib/site.ts";
import { reportReads } from "../../../../../lib/reportReads.ts";

/**
 * Rebuilt when the league's results change (as the league page), else every
 * six hours at most; and on match day, while the game has no final score,
 * when its own state is fetched: hourly until an hour before kick-off and
 * every 10 minutes from then (matchDayRevalidate: match day starts six hours
 * before kick-off, so a page built before it is rebuilt in time). Once the
 * game has its final score the page is back to six hours (settledGameState
 * in src/lib/matchPreview.ts).
 * Its own literal is the longest it may go (Next only takes a literal here): what it
 * reads sets the real clock, six hours (24 with choice A, src/lib/costChoices.ts: the
 * league's data and the outlook marker are kept that long, and a page follows the
 * shortest-lived entry it reads). With choice A, a game
 * due within the next day keeps the six hours (matchDayClock), so its page is still
 * rebuilt by match day.
 * A settled game (decision C: its final score in, kicked off more than
 * SETTLED_MATCH_DAYS days ago) is built from its frozen record instead
 * (src/lib/settledMatch.ts): no league data read, so a new result elsewhere leaves
 * it alone; it's rebuilt when the refresh job sees the game itself corrected
 * (matchSettledTag), or after 30 days: this literal (every other page reads an
 * entry kept 24 hours at most). A game settles after it has left the index window
 * (both 7 days after kick-off; settling waits for the day after the address's
 * date), so a settled page says noindex; were one still inside the window, it
 * would last only until it leaves it (indexWindowClock).
 */
export const revalidate = 2592000;
/** Three season simulations for "What this result means" on a first visit. */
export const maxDuration = 60;

type Params = Promise<{ locale: string; league: string; matchSlug: string }>;

/** Every match page is rendered on its first visit, then kept and refreshed (ISR): none at build time. */
export function generateStaticParams() {
  return [];
}

const langOf = (locale: string) => (["en", "pt", "es"].includes(locale) ? locale : "en") as SiteLocale;
/** Dates in British English ("15 Nov 2026", "15:00"), like the rest of the site's English. */
const dateLocale = (lang: SiteLocale) => (lang === "en" ? "en-GB" : lang);

/** The values every heading, title and description shares. */
function textValues(loaded: MatchView, lang: SiteLocale) {
  const { match, result, odds, xg, league, timeZone } = loaded;
  const pct = (share: number) => percent(share, lang);
  return {
    home: match.home.name,
    away: match.away.name,
    league: league.name,
    date: new Intl.DateTimeFormat(dateLocale(lang), { day: "numeric", month: "short", year: "numeric", timeZone }).format(new Date(match.fixture.utcDate)),
    homeWin: pct(odds.home),
    draw: pct(odds.draw),
    awayWin: pct(odds.away),
    homeXg: xg.home.toFixed(1),
    awayXg: xg.away.toFixed(1),
    homeGoals: result?.home ?? 0,
    awayGoals: result?.away ?? 0,
  };
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, league: slug, matchSlug } = await params;
  const loaded = await loadMatchView(slug, matchSlug);
  if (!loaded || "moved" in loaded) return {};
  const lang = langOf(locale);
  const t = await getTranslations({ locale, namespace: "Match" });
  const values = textValues(loaded, lang);
  const played = loaded.state === "played";
  const title = t(played ? "titlePlayed" : "title", values);
  const description = t(played ? "descriptionPlayed" : "description", values);
  const path = loaded.match.path;
  return {
    title,
    description,
    alternates: alternates(locale, path),
    // Games far from today (kicked off over INDEX_PAST_DAYS ago, or over INDEX_NEXT_DAYS ahead: src/lib/indexPolicy.ts):
    // the page loads, search engines are pointed at the current ones. A page's `robots` replaces the layout's whole
    // (metadata merges shallowly), its `googleBot` with it, so no indexable googlebot tag is left behind.
    ...(matchPageIndexed(loaded.match.fixture.utcDate) ? {} : { robots: { index: false, follow: true } }),
    // The card comes from the opengraph-image and twitter-image files next to this page.
    openGraph: { type: "website", siteName: SITE_NAME, title, description, url: `/${locale}${path}`, locale: OG_LOCALE[locale] },
    twitter: { card: "summary_large_image", title, description },
  };
}

const FORM: Record<FormResult, { icon: IconName; className: string }> = {
  W: { icon: "check", className: "bg-pitch-600 text-white" },
  D: { icon: "minus", className: "bg-zinc-400 text-white dark:bg-zinc-500" },
  L: { icon: "x", className: "bg-red-500 text-white" },
};

const cardBase = "rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900";
const card = `${cardBase} p-4`;
const h2 = "flex items-center gap-2 text-[17px] font-bold";
const h2Icon = "shrink-0 text-pitch-600";

export default async function MatchPage({ params }: { params: Params }) {
  const { locale, league: slug, matchSlug } = await params;
  setRequestLocale(locale);
  reportReads("match");
  const loaded = await loadMatchView(slug, matchSlug);
  if (!loaded) notFound();
  // A game moved to another day: its new address.
  if ("moved" in loaded) permanentRedirect(`/${locale}${loaded.moved}`);
  const lang = langOf(locale);
  const [t, tc, seo] = await Promise.all([getTranslations("Match"), getTranslations("Club"), getTranslations("Seo")]);
  const { league, match, result, state, odds, xg, scores, scope, homeClub, awayClub, venue, timeZone, season, settled } = loaded;
  const { fixture, home, away } = match;
  const pct = (share: number) => percent(share, lang);
  const values = textValues(loaded, lang);
  const played = state === "played";
  const subtitle = t(played ? "subtitlePlayed" : "subtitle", { league: league.name, matchday: t("matchday", { n: fixture.matchday }) });
  const simulator = league.simulatorName[lang];
  const leaguePath = `/${league.slug}`;
  const pageUrl = `${SITE_URL}/${locale}${match.path}`;
  // Club pages exist for this season's clubs (an old game's club may have gone down since).
  const clubPage = (team: Team): string | undefined => loaded.pages[team.id];
  const tableName = (club: ClubCard) => (scope === "eachTable" && club.group ? club.group[lang] : scope === "annual" && league.annual ? league.annual.name[lang] : league.name);


  const scoreText = (s: { home: number; away: number }) => `${s.home}–${s.away}`;

  /**
   * One side of the H1: crest and name (name, crest for the home side from tablets up, so both crests sit by the "vs";
   * crest above name on phones). The full name always (visually from tablets up); a phone shows the short one.
   */
  const side = (team: Team, isHome: boolean) => {
    const { full, short } = h1Names(team);
    const names = short ? (
      <>
        <span className="sr-only sm:not-sr-only">{full}</span>
        <span aria-hidden="true" className="block truncate sm:hidden">
          {short}
        </span>
      </>
    ) : (
      <span className="block truncate sm:whitespace-normal">{full}</span>
    );
    const page = clubPage(team);
    return (
      <span className={`flex min-w-0 flex-col items-center gap-1.5 text-center sm:gap-3 ${isHome ? "sm:flex-row-reverse sm:text-right" : "sm:flex-row sm:text-left"}`}>
        <span className="shrink-0 max-sm:*:size-12">
          <TeamBadge team={team} size={40} textless />
        </span>
        {page ? (
          <IntentLink href={page} className="max-w-full hover:underline" data-testid="match-club-link">
            {names}
          </IntentLink>
        ) : (
          <span className="max-w-full">{names}</span>
        )}
      </span>
    );
  };

  const outcomes = [
    { key: "home", label: t("win", { team: home.shortName }), share: odds.home, text: "text-pitch-600 dark:text-pitch-500", bar: "bg-pitch-500" },
    { key: "draw", label: t("draw"), share: odds.draw, text: "text-center text-zinc-600 dark:text-zinc-300", bar: "bg-zinc-400" },
    { key: "away", label: t("win", { team: away.shortName }), share: odds.away, text: "text-right text-blue-600 dark:text-blue-400", bar: "bg-blue-600" },
  ];
  const maxScore = Math.max(...scores.map((s) => s.p));
  // The verdict: for a game still to play, under way or postponed (a played one has its real score).
  const verdict = played ? null : matchVerdict({ odds });
  const verdictText = verdict && verdictValues({ odds, scores, xg, home, away }, verdict, lang);
  const clubs = [
    [home, homeClub],
    [away, awayClub],
  ] as const;
  // Each club's column of the form table: a cell, or a dash for a club without a table row.
  const cells = (cell: (club: ClubCard) => ReactNode) =>
    clubs.map(([team, club]) => (
      <td key={team.id} className="px-1">
        {club ? cell(club) : "–"}
      </td>
    ));

  return (
    <div className="flex flex-col gap-3.5" data-testid="match-page" data-state={state} {...(settled ? { "data-settled": "true" } : {})}>
      <JsonLd
        data={[
          {
            "@type": "SportsEvent",
            name: `${home.name} vs ${away.name}`,
            sport: "Soccer",
            startDate: fixture.utcDate,
            // schema.org's statuses are about scheduling: a game played as planned stays
            // EventScheduled ("taking place or has taken place on the startDate as
            // scheduled"); there is no completed status.
            eventStatus: state === "off" ? "https://schema.org/EventPostponed" : "https://schema.org/EventScheduled",
            url: pageUrl,
            inLanguage: HREFLANG[locale],
            description: t(played ? "descriptionPlayed" : "description", values),
            homeTeam: { "@type": "SportsTeam", name: home.name, ...(clubPage(home) ? { url: `${SITE_URL}/${locale}${clubPage(home)}` } : {}), ...(home.crest ? { logo: home.crest } : {}) },
            awayTeam: { "@type": "SportsTeam", name: away.name, ...(clubPage(away) ? { url: `${SITE_URL}/${locale}${clubPage(away)}` } : {}), ...(away.crest ? { logo: away.crest } : {}) },
            competitor: [
              { "@type": "SportsTeam", name: home.name },
              { "@type": "SportsTeam", name: away.name },
            ],
            ...(venue ? { location: { "@type": "Place", name: venue } } : {}),
            superEvent: { "@type": "SportsEvent", name: `${league.name} ${season}`, url: `${SITE_URL}/${locale}${leaguePath}` },
            organizer: { "@type": "SportsOrganization", name: league.name, url: `${SITE_URL}/${locale}${leaguePath}` },
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: seo("breadcrumbHome"), item: `${SITE_URL}/${locale}` },
              { "@type": "ListItem", position: 2, name: simulator, item: `${SITE_URL}/${locale}${leaguePath}` },
              { "@type": "ListItem", position: 3, name: `${home.name} vs ${away.name}`, item: pageUrl },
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
        <span className="truncate">
          {home.shortName} {t("vs")} {away.shortName}
        </span>
      </nav>

      {/* The game, its prediction and the verdict, in one card. */}
      <div className={`${cardBase} space-y-4 bg-gradient-to-b from-pitch-50 to-transparent p-3.5 sm:p-5 dark:from-pitch-900/20`} data-testid="match-scoreboard">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Link
            href={leaguePath}
            className="inline-flex max-w-full items-center gap-2 rounded-full bg-pitch-50 px-3 py-1 text-xs font-bold uppercase tracking-wide text-pitch-700 hover:bg-pitch-100 dark:bg-pitch-900/40 dark:text-pitch-100"
          >
            <Flag code={league.flag} width={18} />
            <span className="truncate">
              {league.name} {season}
            </span>
          </Link>
          <span className="text-[13px] text-zinc-500">{t("matchday", { n: fixture.matchday })}</span>
        </div>
        <div className="space-y-2 text-center">
          <h1 className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 text-[19px] font-bold leading-tight sm:text-3xl sm:font-extrabold sm:tracking-tight" data-testid="match-h1">
            {side(home, true)}
            <span className="text-sm font-semibold text-zinc-400 sm:text-lg">{t("vs")}</span>
            {side(away, false)}
          </h1>
          {played && result ? (
            <div className="flex flex-col items-center gap-1">
              <span className="rounded-lg bg-zinc-100 px-4 py-2 text-3xl font-extrabold tabular-nums dark:bg-zinc-800" data-testid="match-final-score">
                {scoreText(result)}
              </span>
              <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{t("fullTime")}</span>
            </div>
          ) : state === "live" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700 dark:bg-red-900/40 dark:text-red-200">
              <Icon name="clock" size={12} />
              {t("live")}
            </span>
          ) : (
            state === "off" && <span className="inline-block rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">{t("postponed")}</span>
          )}
          <p className="text-[13.5px] font-medium text-zinc-600 dark:text-zinc-400" data-testid="match-subtitle">
            {subtitle}
          </p>
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
            <span className="flex items-center gap-1.5">
              <Icon name="calendar-days" size={16} className="shrink-0" />
              <LocalKickoff iso={fixture.utcDate} locale={dateLocale(lang)} timeZone={timeZone} yourTime={t("yourTime")} initial={kickoffText(fixture.utcDate, dateLocale(lang), timeZone, true)} />
            </span>
            {venue && (
              <span className="flex min-w-0 items-center gap-1.5" data-testid="match-venue">
                <Icon name="map-pin" size={16} className="shrink-0" />
                <span className="truncate">{venue}</span>
              </span>
            )}
          </div>
          {state === "live" && <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("liveNote")}</p>}
          {state === "off" && <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("postponedNote")}</p>}
        </div>

        <section className="space-y-2 border-t border-zinc-200 pt-4 dark:border-zinc-800" data-testid="match-prediction">
          <h2 className="text-[13px] font-semibold text-zinc-500">{t(played ? "preMatchTitle" : "predictionTitle")}</h2>
          <div role="img" aria-label={t("oddsLabel", { home: home.shortName, away: away.shortName, homeWin: pct(odds.home), draw: pct(odds.draw), awayWin: pct(odds.away) })}>
            {/* Each outcome over its share of the bar (a narrow one keeps room for its number). */}
            <div className="grid gap-2 text-[23px] font-extrabold leading-tight tabular-nums sm:text-[28px]" style={{ gridTemplateColumns: `minmax(84px,${odds.home}fr) minmax(70px,${odds.draw}fr) ${odds.away}fr` }}>
              {outcomes.map((o) => (
                <div key={o.key} className={`min-w-0 ${o.text}`} data-outcome={o.key}>
                  {pct(o.share)}
                  <p className="truncate text-xs font-medium text-zinc-500">{o.label}</p>
                </div>
              ))}
            </div>
            <div className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-full">
              {outcomes.map((o) => (
                <span key={o.key} className={o.bar} style={{ flex: o.share }} />
              ))}
            </div>
          </div>
          {verdict && verdictText && (
            <p className="mt-4 flex gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm sm:text-[15px] dark:border-zinc-800 dark:bg-zinc-950/60" data-testid="match-verdict">
              <Icon name="target" size={18} className="mt-0.5 shrink-0 text-pitch-600" />
              <span>
                <b>{t(`verdict.${verdict.lead}`, verdictText)}</b> {t("verdictScore", verdictText)}
              </span>
            </p>
          )}
        </section>
      </div>

      <div className={`grid gap-3.5 *:min-w-0 ${loaded.impact ? "md:grid-cols-2" : ""}`}>
        <section className={card}>
          <h2 className={h2}>
            <Icon name="goal" size={18} className={h2Icon} />
            {t("likelyTitle")}
          </h2>
          <h3 className="mt-3 text-sm font-semibold">{t("xgTitle")}</h3>
          <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3" data-testid="match-xg">
            <span className="truncate text-sm font-medium">{home.shortName}</span>
            <span className="text-2xl font-extrabold tabular-nums">
              {xg.home.toFixed(2)} <span className="text-zinc-400">–</span> {xg.away.toFixed(2)}
            </span>
            <span className="truncate text-right text-sm font-medium">{away.shortName}</span>
          </div>
          <h3 className="mt-4 text-sm font-semibold">{t("scoresTitle")}</h3>
          <ol className="mt-2 space-y-1.5 text-sm tabular-nums *:grid *:grid-cols-[3rem_minmax(0,1fr)_3rem] *:items-center *:gap-2" data-testid="match-scores">
            {scores.map((s) => (
              <li key={`${s.home}-${s.away}`}>
                <b>{scoreText(s)}</b>
                <span className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
                  <span className="block h-full rounded-full bg-pitch-600" style={{ width: `${(s.p / maxScore) * 100}%` }} />
                </span>
                <span className="text-right text-zinc-600 dark:text-zinc-300">{pct(s.p)}</span>
              </li>
            ))}
          </ol>
          {/* The dice: for a game still to play (a played one has its real score). */}
          {!played && (
            <div className="mt-4 space-y-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <h3 className="text-xs font-semibold text-zinc-500">{t("diceTitle")}</h3>
              <MatchDice
                xg={xg}
                rho={loaded.rho}
                home={home.shortName}
                away={away.shortName}
                labels={{ button: t("diceButton"), again: t("diceAgain"), result: t("diceResult", { score: "{score}" }) }}
              />
              <p className="text-xs text-zinc-500">{t("diceNote")}</p>
            </div>
          )}
        </section>
        {/* "What this result means": three more season simulations, fetched once the page has loaded. */}
        {loaded.impact && <MatchImpact src={`/${locale}${match.path}/impact`} title={t("impactTitle")} />}
      </div>

      <div className="mt-3.5 grid items-start gap-3.5 *:min-w-0 sm:mt-5 md:grid-cols-2">
        <section className={card} data-testid="match-form-table">
          <h2 className={h2}>
            <Icon name="list-ordered" size={18} className={h2Icon} />
            {t("formTitle")}
          </h2>
          <table className="mt-2 w-full table-fixed text-center text-sm tabular-nums">
            <thead>
              <tr>
                <td className="w-[22%] sm:w-[28%]" />
                {clubs.map(([team, club]) => {
                  const { full, short } = h1Names(team);
                  return (
                    <th key={team.id} scope="col" className="px-1 pb-1 align-top text-sm font-bold" data-testid="match-team">
                      <span className="flex flex-col items-center gap-1">
                        <TeamBadge team={team} size={30} />
                        {short ? (
                          <>
                            <span className="sr-only sm:not-sr-only">{full}</span>
                            <span aria-hidden="true" className="max-w-full truncate sm:hidden">
                              {short}
                            </span>
                          </>
                        ) : (
                          <span className="max-w-full truncate sm:whitespace-normal">{full}</span>
                        )}
                        {/* A settled game: its clubs' table as it stood after it, not now (their pages have the live numbers). */}
                        {settled && club && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500" data-testid="match-after">
                            <Icon name="history" size={12} className="shrink-0" />
                            {t("afterMatch")}
                          </span>
                        )}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/70 *:*:py-2 dark:divide-zinc-800 [&_th]:pr-1 [&_th]:text-left [&_th]:text-xs [&_th]:font-normal [&_th]:text-zinc-500">
              <tr className="text-lg font-extrabold">
                <th scope="row">
                  {t("position")}
                </th>
                {cells((club) => (
                  <>
                    {ordinal(club.row.position, lang)}
                    <span className="block truncate text-[11px] font-normal text-zinc-500">{tableName(club)}</span>
                  </>
                ))}
              </tr>
              <tr className="text-lg font-extrabold">
                <th scope="row">
                  {t("points")}
                </th>
                {cells((club) => club.row.points)}
              </tr>
              <tr>
                <th scope="row">
                  {t("played")}
                </th>
                {cells((club) => (
                  <>
                    <b className="text-lg">{club.row.played}</b>{" "}
                    <span className="text-xs text-zinc-500">
                      ({club.row.won}-{club.row.drawn}-{club.row.lost})
                    </span>
                  </>
                ))}
              </tr>
              <tr>
                <th scope="row">
                  {t("form")} <span className="block text-[11px]">{t("formLatest")}</span>
                </th>
                {cells((club) => (
                  <span className={`flex flex-wrap justify-center gap-0.5 ${club.row.form.length ? "*:inline-flex *:size-[18px] *:items-center *:justify-center *:rounded" : ""}`} data-testid="match-form">
                    {club.row.form.length === 0 ? (
                      <span className="text-xs text-zinc-500">{t("formEmpty")}</span>
                    ) : (
                      club.row.form.map((r, i) => (
                        <span key={i} className={FORM[r].className} data-result={r}>
                          <Icon name={FORM[r].icon} size={12} strokeWidth={3} title={tc(`formResult.${r}`)} />
                        </span>
                      ))
                    )}
                  </span>
                ))}
              </tr>
            </tbody>
          </table>
          <div className="mt-3 flex flex-wrap justify-around gap-x-4 gap-y-2">
            {clubs.map(
              ([team]) =>
                clubPage(team) && (
                  <IntentLink key={team.id} href={clubPage(team)!} className="inline-flex items-center gap-1 text-sm font-semibold text-pitch-700 hover:underline dark:text-pitch-300">
                    {t("seasonChances", { club: team.shortName })}
                    <Icon name="chevron-right" size={14} />
                  </IntentLink>
                ),
            )}
          </div>
        </section>

        <section className={card}>
          <h2 className={h2}>
            <Icon name="info" size={18} className={h2Icon} />
            {t("methodTitle")}
          </h2>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{t(played ? "preMatchNote" : "predictionNote")}</p>
          <Link
            href={leaguePath}
            className="mt-4 flex h-11 w-full max-w-full items-center justify-center gap-2 rounded-lg bg-pitch-600 px-4 text-sm font-semibold text-white hover:bg-pitch-700 sm:inline-flex sm:w-auto"
            data-testid="match-simulate"
          >
            <Icon name="dices" size={18} />
            <span className="truncate">{t("simulate", { league: league.name })}</span>
          </Link>
        </section>
      </div>
    </div>
  );
}

