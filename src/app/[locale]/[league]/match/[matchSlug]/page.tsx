import "../../../../../components/football-pages.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, permanentRedirect } from "next/navigation";
import { Flag } from "../../../../../components/Flag.tsx";
import { Icon, type IconName } from "../../../../../components/Icon.tsx";
import { JsonLd } from "../../../../../components/JsonLd.tsx";
import { LocalKickoff } from "../../../../../components/LocalKickoff.tsx";
import { compactKickoffText } from "../../../../../lib/kickoffText.ts";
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

  const side = (team: Team) => {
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
      <span className="match-side">
        <TeamBadge team={team} size={84} eager textless />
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
    <div className="football-page match-hub" data-testid="match-page" data-state={state} {...(settled ? { "data-settled": "true" } : {})}>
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
      <div className="match-stage" data-testid="match-scoreboard">
        <div className="match-meta">
          <Link href={leaguePath}><Flag code={league.flag} width={18} />{league.name} {season}</Link>
          <span>{t("matchday", { n: fixture.matchday })}</span>
          {venue && <span data-testid="match-venue"><Icon name="map-pin" size={15} />{venue}</span>}
        </div>
        <div className="match-pitch">
          <h1 data-testid="match-h1">
            {side(home)}
            <span className="sr-only">{t("vs")}</span>
            {side(away)}
          </h1>
          <div className="match-centre">
            {played && result && (
              <>
                <strong data-testid="match-final-score">{scoreText(result)}</strong>
                <b>{t("fullTime")}</b>
              </>
            )}
            {(state === "live" || state === "off") && <b>{t(state === "live" ? "live" : "postponed")}</b>}
            <LocalKickoff
              iso={fixture.utcDate}
              locale={dateLocale(lang)}
              timeZone={timeZone}
              yourTime={t("yourTime")}
              compact="scoreboard"
              initial={compactKickoffText(fixture.utcDate, dateLocale(lang), timeZone)}
            />
            {!played && (
              <MatchDice
                xg={xg}
                rho={loaded.rho}
                home={home.shortName}
                away={away.shortName}
                labels={{
                  button: t("diceButton"),
                  again: t("diceAgain"),
                  result: t("diceResult", { score: "{score}" }),
                  reset: t("resetRoll"),
                  title: t("rolledScore"),
                  note: t("diceNote"),
                }}
              />
            )}
          </div>
        </div>
        <p className="sr-only" data-testid="match-subtitle">{subtitle}</p>
        {(state === "live" || state === "off") && <p className="match-note">{t(state === "live" ? "liveNote" : "postponedNote")}</p>}
        <section className="match-forecast" data-testid="match-prediction">
          <h2>{t(played ? "preMatchTitle" : "predictionTitle")}</h2>
          <div role="img" aria-label={t("oddsLabel", { home: home.shortName, away: away.shortName, homeWin: pct(odds.home), draw: pct(odds.draw), awayWin: pct(odds.away) })}>
            <div className="match-prices">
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

      <div className="match-detail">
        <section>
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
              <li key={`${s.home}-${s.away}`} data-winner={s.home === s.away ? "draw" : s.home > s.away ? "home" : "away"}>
                <b>{scoreText(s)}</b>
                <span className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
                  <span className="block h-full rounded-full bg-pitch-600" style={{ width: `${(s.p / maxScore) * 100}%` }} />
                </span>
                <span className="text-right text-zinc-600 dark:text-zinc-300">{pct(s.p)}</span>
              </li>
            ))}
          </ol>
        </section>
        <section data-testid="match-form-table">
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
      </div>
      {loaded.impact && <MatchImpact src={`/${locale}${match.path}/impact`} title={t("impactTitle")} />}
      <section className="match-method">
        <div>
          <h2 className={h2}>
            <Icon name="info" size={18} className={h2Icon} />
            {t("methodTitle")}
          </h2>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{t(played ? "preMatchNote" : "predictionNote")}</p>
        </div>
        <Link href={leaguePath} className="football-cta" data-testid="match-simulate">
          <Icon name="dices" size={18} className="shrink-0" />
          <span>{t("simulate", { league: league.name })}</span>
        </Link>
      </section>
    </div>
  );
}

