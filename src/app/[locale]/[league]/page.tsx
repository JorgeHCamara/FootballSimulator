import { domesticPriors, leagueMatchParams } from "../../../lib/priors.ts";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdSlot } from "../../../components/AdSlot.ts";
import { ClientMessages } from "../../../components/ClientMessages.tsx";
import { CupSimulator } from "../../../components/CupSimulator.tsx";
import { LeagueFactsSection } from "../../../components/LeagueFactsSection.tsx";
import { ProjectedSection, projectedSlot } from "../../../components/ProjectedSection.tsx";
import { ClampedIntro } from "../../../components/ClampedIntro.tsx";
import { LeagueFaq } from "../../../components/LeagueFaq.tsx";
import { Faq } from "../../../components/Faq.tsx";
import { Flag } from "../../../components/Flag.tsx";
import { JsonLd } from "../../../components/JsonLd.tsx";
import { SimSummary } from "../../../components/SimSummary.tsx";
import { LeagueSimulator } from "../../../components/LeagueSimulator.tsx";
import { TournamentSwitch } from "../../../components/TournamentSwitch.tsx";
import { COMPETITIONS, getCompetitionBySlug, type CompetitionConfig } from "../../../config/competitions.ts";
import { cupForSeason, cupSeasonOver, cupSeasonYear, type CupConfig } from "../../../config/cups.ts";
import { dateLocale } from "../../../lib/oddsText.ts";
import type { LeagueConfig, SiteLocale } from "../../../config/leagues.ts";
import { CUP_SCOPE, LEAGUE_SCOPE } from "../../../i18n/clientMessages.ts";
import { Link } from "../../../i18n/navigation.ts";
import { IntentLink } from "../../../components/IntentLink.tsx";
import { routing } from "../../../i18n/routing.ts";
import { getCupData, type CupData } from "../../../lib/cupData.ts";
import { getContinentalPriors, getExternalSeeds } from "../../../lib/continental.ts";
import { indexedMatchIds } from "../../../lib/indexPolicy.ts";
import { leagueIntro } from "../../../lib/leagueIntro.ts";
import { leagueEditorial } from "../../../data/leagueIntros.ts";
import { getLeagueData, seasonOver, type LeagueData } from "../../../lib/leagueData.ts";
import { berthNames, continentalSource, warmBerths, withBerths } from "../../../lib/berthData.ts";
import { packFixtures } from "../../../lib/fixturePack.ts";
import { HREFLANG, OG_LOCALE, SITE_NAME, SITE_URL, alternates, faqJsonLd, fill, type FaqItem } from "../../../lib/site.ts";
import { sharedLeagueOutlook } from "../../../lib/sharedOutlook.ts";
import {
  competitionKeywords,
  continentalSummaryCopy,
  cupSummaryCopy,
  datasetModified,
  gamesForStamp,
  leagueDatasetMeasures,
  leagueSummaryCopy,
  simulationDatasetJsonLd,
} from "../../../lib/simSummary.ts";
import { Icon } from "../../../components/Icon.tsx";
import { hasClubPages } from "../../../lib/clubs.ts";
import { pageClock } from "../../../lib/sharedOutlook.ts";
import { latestReportPath, readSnapshots, seasonReports } from "../../../lib/oddsReports.ts";
import { chanceAnchor, snapshotOutcomeKey, snapshotOutcomes } from "../../../lib/chancePages.ts";
import { chanceRacesSlot } from "../../../components/ChanceRaces.tsx";
import { hasPastWinners, leagueWinners, pastWinnersPath } from "../../../lib/winnersData.ts";
import { pastWinnersArticle } from "../../../lib/winners.ts";
import { packWinners } from "../../../lib/winnersPack.ts";
import { PastWinners } from "../../../components/PastWinners.tsx";
import { cupNow, leagueNow } from "../../../lib/competitionNow.ts";
import { hubMeta, hubWording, META_KEYS, seoValues, type Wording } from "../../../lib/hubMeta.ts";
import { CompetitionNow, competitionNowFaq } from "../../../components/CompetitionNow.tsx";
import { reportReads } from "../../../lib/reportReads.ts";
import { clientCup, clientCupData, clientLeague } from "../../../lib/clientConfig.ts";
import { packTeams } from "../../../lib/teamPack.ts";

/**
 * Rebuilt when the league's results change, else every six hours at most:
 * the league's data is only replaced when new results are in (/api/revalidate/leagues revalidates its tags; see leagueDataKeepSeconds), and a league whose data is kept an hour (no route, football-data.org) still refreshes hourly through its fetches; a cup's draw is kept a day with the job on, which expires its tag when the draw or a result changes (refreshCups).
 * Its own literal is the longest it may go (Next only takes a literal here): what it
 * reads sets the real clock, six hours (24 with choice A, src/lib/costChoices.ts: the
 * league's data and the outlook marker are kept that long, and a page follows the
 * shortest-lived entry it reads).
 */
export const revalidate = 86400;

type Params = Promise<{ locale: string; league: string }>;

export function generateStaticParams() {
  return routing.locales.flatMap((locale) => COMPETITIONS.map((c) => ({ locale, league: c.slug })));
}


/** The season a page covers: a season of several tournaments ("Clausura 2026") is shown by its year. */
const pageSeason = (data: { season: string; tournaments?: unknown[] }) => (data.tournaments ? (data.season.split(" ").at(-1) ?? data.season) : data.season);

type Loaded = { kind: "league"; config: LeagueConfig; data: LeagueData; wording: Wording } | { kind: "cup"; config: CupConfig; data: CupData; wording: "cup" | "cupBracket" };

async function load(slug: string): Promise<Loaded | undefined> {
  const competition = getCompetitionBySlug(slug);
  if (!competition) return undefined;
  if (competition.kind === "cup") {
    const data = await getCupData(competition.cup);
    // The cup as the season shown plays it (CupConfig.formats: the Copa do Brasil's rounds change with its clubs).
    const cup = cupForSeason(competition.cup, cupSeasonYear(data.seasonKey));
    return { kind: "cup", config: cup, data, wording: hubWording({ kind: "cup", cup }) as "cup" | "cupBracket" };
  }
  const { league } = competition;
  const wording = hubWording(competition);
  // The season's berths, where they move the places (the Brasileirão's, issue #195): read cache-only, never fetched.
  return { kind: "league", config: league, data: await withBerths(league, await getLeagueData(league)), wording };
}

/** Leaves the complete berths in the data cache from a cup's or the Libertadores' page (never fails the page). */
async function warmBerthsFrom(loaded: Loaded): Promise<void> {
  try {
    if (loaded.kind === "cup") {
      const { season, teams, real } = loaded.data;
      await warmBerths("cup", loaded.config.code, { cup: { season, teams, real } });
    } else if (loaded.config.code === "LIB") await warmBerths("continental", "LIB", { continental: continentalSource(loaded.config, loaded.data) });
  } catch (error) {
    console.warn("berths: not warmed:", error);
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, league: slug } = await params;
  const loaded = await load(slug);
  if (!loaded) return {};
  const t = await getTranslations({ locale, namespace: "Metadata" });
  // Its title and description (src/lib/hubMeta.ts: tested for every page and language).
  const { title, description } = hubMeta(loaded.config, loaded.wording, locale as SiteLocale, pageSeason(loaded.data), t as never);
  return {
    title,
    description,
    alternates: alternates(locale, `/${loaded.config.slug}`),
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: OG_LOCALE[locale],
      title,
      description,
      url: `/${locale}/${loaded.config.slug}`,
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function LeaguePage({ params }: { params: Params }) {
  const { locale, league: slug } = await params;
  setRequestLocale(locale);
  reportReads("league");
  const loaded = await load(slug);
  if (!loaded) notFound();
  // The cup's and the Libertadores' own pages are where their data is read at runtime: they leave the complete berths
  // the Brasileirão's pages read in the data cache (#210), which what the build kept doesn't reach on a prebuilt deploy.
  await warmBerthsFrom(loaded);
  // A cup's or a continental competition's page reads no outlook marker (the safety net every page with club
  // pages reads, see markPage), and a render that shares another language's load in flight (a build) reads no
  // entry of its own: the net, as before this page's literal became the longer one.
  if (loaded.kind === "cup" || !hasClubPages(loaded.config)) await pageClock(loaded.config.code);

  // The latest "what changed" report (domestic leagues with snapshots), and the chance pages its places make.
  const latestSnapshot =
    loaded.kind === "league" && hasClubPages(loaded.config) ? seasonReports(await readSnapshots(loaded.config.code, { quiet: true }), loaded.data.seasonKey)?.snapshots.at(-1) : undefined;
  const latestOdds = latestSnapshot?.round;
  const chanceLinks = loaded.kind === "league" && latestSnapshot ? snapshotOutcomes(loaded.config, latestSnapshot).map((o) => ({ outcome: o, ...snapshotOutcomeKey(loaded.config, latestSnapshot, o) })) : [];
  const [oddsT, chancesT] = await Promise.all([getTranslations("Odds"), getTranslations("Chances")]);
  const [t, seo, faqT, meta] = await Promise.all([
    getTranslations("Simulator"),
    getTranslations("Seo"),
    getTranslations("Faq"),
    getTranslations("Metadata"),
  ]);
  const { config, data, wording } = loaded;
  const lang = locale as SiteLocale;
  const values = seoValues(config, lang, pageSeason(data));
  const pageCopy = hubMeta(config, wording, lang, pageSeason(data), meta as never);
  const faqKey =
    wording === "cup" ||
    wording === "cupBracket" ||
    wording === "continental" ||
    wording === "continentalGroups" ||
    wording === "zones" ||
    wording === "reducido" ||
    wording === "tournaments" ||
    wording === "liguilla" ||
    wording === "promotionPath"
      ? wording
      : wording === "playoffs"
        ? "leaguePlayoffs"
        : "league";
  // Cups: the FAQ explains where this cup's ratings come from.
  const cupT = await getTranslations("Cup");
  const cupPageT = await getTranslations("CupPage");
  const faqValues = loaded.kind === "cup" ? { ...values, ratingNote: cupT(`ratingNote.${loaded.config.code}`) } : values;
  // Group-stage formats differ per competition (Libertadores, Sudamericana).
  const faqPath = wording === "continentalGroups" ? `${faqKey}.${config.code}` : faqKey;
  // "{Competition} right now" (src/lib/competitionNow.ts): only from the data this page has already loaded.
  const nowLeague =
    loaded.kind === "league"
      ? leagueNow({
          league: loaded.config,
          teams: loaded.data.teams,
          fixtures: loaded.data.fixtures,
          ...(loaded.data.groups ? { groups: loaded.data.groups } : {}),
          ...(loaded.data.deductions ? { deductions: loaded.data.deductions } : {}),
          ...(latestSnapshot ? { snapshot: latestSnapshot } : {}),
        })
      : undefined;
  const nowCup = loaded.kind === "cup" ? cupNow(loaded.config, loaded.data.real) : undefined;
  const nowTeams = loaded.data.teams;
  // Every club's title, promotion, play-off and relegation chances (the league's chance pages until issue #171), in
  // the simulator's Chances view, with the questions they answer added to the FAQ.
  const chanceRaces = loaded.kind === "league" && hasClubPages(loaded.config) ? await chanceRacesSlot({ slug: loaded.config.slug, locale: locale as SiteLocale }) : null;
  // The FAQ: the competition's own questions, then those the section's data answers (the same on the page and in its structured data).
  const faq = [
    ...(faqT.raw(faqPath) as FaqItem[]).map((item) => ({ q: fill(item.q, faqValues), a: fill(item.a, faqValues) })),
    ...(chanceRaces?.faq ?? []),
    ...(await competitionNowFaq({ ...(nowLeague ? { league: nowLeague } : {}), ...(nowCup ? { cup: nowCup } : {}) }, nowTeams, { competition: config.name, season: pageSeason(data) }, lang)),
  ];
  const pageUrl = `${SITE_URL}/${locale}/${config.slug}`;
  const intro =
    wording === "cupBracket"
      ? "introCupBracket"
      : wording === "cup"
        ? "introCup"
        : wording === "continental"
          ? "introContinental"
          : wording === "continentalGroups"
            ? (`introContinentalGroups.${config.code}` as "intro")
          : wording === "playoffs"
            ? "introPlayoffs"
            : wording === "zones"
              ? "introZones"
              : wording === "stages"
                ? "introStages"
              : wording === "promotionPath"
                ? "introPromotionPath"
              : wording === "reducido"
                ? "introReducido"
              : wording === "tournaments"
                ? "introTournaments"
                : wording === "liguilla"
                  ? "introLiguilla"
              : "intro";
  // Continental competitions: clubs joining the knockout phase from another
  // competition (Sudamericana: Libertadores third places), and ratings that
  // start from each club's domestic league.
  const external = loaded.kind === "league" ? await getExternalSeeds(loaded.config) : undefined;
  const leagueTeams =
    loaded.kind === "league"
      ? [...loaded.data.teams, ...(external?.teams ?? []).filter((t) => !loaded.data.teams.some((own) => own.id === t.id))]
      : [];
  // Starting ratings: continental competitions from each club's domestic
  // league, domestic leagues from last season (src/data/priors).
  const priorStrengths =
    loaded.kind !== "league"
      ? undefined
      : loaded.config.continental
        ? await getContinentalPriors(loaded.config, leagueTeams.map((t) => t.id))
        : domesticPriors(loaded.config.code, loaded.data.seasonYear);
  // The league's rho (and home splits, and its games' xG when its ratings use it) for the match model.
  const matchParams = loaded.kind === "league" && !loaded.config.continental ? leagueMatchParams(loaded.config, loaded.data.seasonYear, loaded.data.xg) : undefined;
  // (A finished league season has no "Simulate rest" button, issue #228: its second step names Replay season instead.)
  const stepKey = (step: "step1" | "step2" | "step3") =>
    step === "step2" && loaded.kind === "league" && wording !== "cup" && wording !== "cupBracket" && seasonDone
      ? "step2Over"
      : wording === "cupBracket" && step === "step2"
      ? "step2CupBracket"
      : wording === "cup" || wording === "cupBracket"
        ? (`${step}Cup` as const)
        : step === "step3" && wording === "playoffs"
          ? "step3Playoffs"
          : step === "step3" && wording === "continental"
            ? "step3Continental"
            : step === "step3" && wording === "continentalGroups"
              ? (`step3ContinentalGroups.${config.code}` as "step3")
              : step === "step3" && wording === "zones"
                ? "step3Zones"
                : step === "step3" && wording === "stages"
                  ? "step3Stages"
                : step === "step3" && wording === "promotionPath"
                  ? "step3PromotionPath"
                : step === "step3" && wording === "reducido"
                  ? "step3Reducido"
                : step === "step3" && wording === "tournaments"
                  ? "step3Tournaments"
                  : step === "step3" && wording === "liguilla"
                    ? "step3Liguilla"
                  : step === "step3" && wording === "leagueAmericas"
                  ? "step3Americas"
                  : step === "step3" && wording === "leagueAsia"
                    ? "step3Asia"
                    : step;

  // The projected final table: inside the simulator's views (Projected, Round by round) for a plain league page;
  // below it for the tournaments' switch (Argentina), which has no such views.
  const tournamentSwitch = loaded.kind === "league" && Boolean(loaded.data.tournaments && loaded.config.annual);
  const projected = loaded.kind === "league" && hasClubPages(loaded.config) && !tournamentSwitch ? await projectedSlot({ league: loaded.config, data: loaded.data, locale: locale as SiteLocale, card: true }) : null;

  // Between seasons (issue #177): the season over (its last game, or its final, played), and the next one's first day
  // while it's still ahead and later than the season shown.
  // Not for a season of several tournaments (Argentina): its current one can end before the next is listed.
  const seasonDone = loaded.kind === "cup" ? cupSeasonOver(loaded.config, loaded.data.real) : !loaded.data.tournaments && seasonOver(loaded.config, loaded.data);
  const nextSeason = config.nextSeason;
  const nextStart =
    seasonDone && nextSeason && nextSeason.season > pageSeason(data) && Date.parse(`${nextSeason.start}T23:59:59Z`) > Date.now()
      ? new Intl.DateTimeFormat(dateLocale(locale as SiteLocale), { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${nextSeason.start}T12:00:00Z`))
      : undefined;
  const nextSummary = nextStart && nextSeason ? { season: nextSeason.season, date: nextStart } : undefined;

  // Shared outlook: already read by the projected table and the chance races on domestic league pages (memoised per request).
  const outlook = loaded.kind === "league" && hasClubPages(loaded.config) ? await sharedLeagueOutlook(loaded.config, loaded.data) : null;
  const dateIso = datasetModified(latestSnapshot?.takenAt, gamesForStamp(loaded.kind, loaded.data));
  const summary =
    loaded.kind === "cup"
      ? cupSummaryCopy({
          cup: loaded.config,
          real: loaded.data.real,
          teams: loaded.data.teams,
          leagueName: config.name,
          season: pageSeason(data),
          locale: lang,
          seasonDone,
          ...(nextSummary ? { nextStart: nextSummary } : {}),
          t: seo as never,
        })
      : loaded.config.continental
        ? continentalSummaryCopy({
            data: loaded.data,
            teams: loaded.data.teams,
            leagueName: config.name,
            season: pageSeason(data),
            locale: lang,
            seasonDone,
            ...(nextSummary ? { nextStart: nextSummary } : {}),
            t: seo as never,
          })
        : outlook
          ? leagueSummaryCopy({
              outlook,
              teams: loaded.data.teams,
              leagueName: config.name,
              season: pageSeason(data),
              locale: lang,
              ...(dateIso ? { dateIso } : {}),
              seasonDone,
              ...(nextSummary ? { nextStart: nextSummary } : {}),
              t: seo as never,
            })
          : undefined;
  const dataset = simulationDatasetJsonLd({
    name: seo("datasetName", { league: config.name, season: pageSeason(data) }),
    description: seo("datasetDescription", { league: config.name, season: pageSeason(data) }),
    url: pageUrl,
    ...(dateIso ? { dateModified: dateIso } : {}),
    keywords: competitionKeywords(config, lang, pageSeason(data)),
    measures: loaded.kind === "cup" || loaded.config.continental ? ["Title chance"] : leagueDatasetMeasures(outlook),
    inLanguage: HREFLANG[locale] ?? locale,
  });

  // Past Winners, for a league with a history file (src/data/history): a third tab beside Table and Chances, to its own page.
  // The games whose match pages are indexable: the fixture list's other preview links are nofollow (#222).
  const indexedMatches = loaded.kind === "league" ? indexedMatchIds(loaded.data.fixtures) : [];
  // The intro under the title (#225): worked out from the fixtures, zones and berths this page already has.
  const leagueIntroText =
    loaded.kind === "league"
      ? leagueIntro({
          league: loaded.config,
          lang,
          season: values.season,
          teams: loaded.data.teams,
          fixtures: loaded.data.fixtures,
          ...(loaded.data.deductions ? { deductions: loaded.data.deductions } : {}),
          ...(loaded.data.berths?.length ? { berths: loaded.data.berths } : {}),
          ...(leagueEditorial(loaded.config.slug, lang) ? { editorial: leagueEditorial(loaded.config.slug, lang)! } : {}),
        })
      : undefined;
  const pastWinners = loaded.kind === "league" && hasPastWinners(loaded.config.slug) ? { href: pastWinnersPath(loaded.config), label: (await getTranslations("PastWinners"))("tab") } : undefined;

  // Issue #257: a league page of one simulator is a compact hero and tabs (the simulator's views), with the recent past
  // winners and the page's text (the whole intro, "right now", the facts, the steps and the FAQ) in views of their own.
  // Every view is in the server's HTML. The cups (issue #258) and the tournaments' switch (Argentina) keep their layout.
  const tabbed = loaded.kind === "league" && !tournamentSwitch;
  const introText = leagueIntroText ? `${leagueIntroText} ${seo(seasonDone ? "introActionOver" : "introAction", values)}` : seo(intro, values);
  const introTestId = leagueIntroText ? "league-intro" : "page-intro";
  const winnerRows = tabbed && pastWinners ? leagueWinners(loaded.config.slug) : undefined;
  const winners =
    pastWinners && winnerRows?.length
      ? {
          label: pastWinners.label,
          short: (await getTranslations("PastWinners"))("tabShort"),
          node: (
            <PastWinners
              rows={packWinners(winnerRows)}
              card
              more={{ href: pastWinners.href, label: (await getTranslations("PastWinners"))("seeAll") }}
              testId="league-past-winners"
            />
          ),
        }
      : undefined;

  const ownSource = "provider" in data && data.provider === "first-party"
    ? config.code === "BSC" || config.code === "COLB" ? t(`firstPartySource.${config.code}`) : t("storedSeasonSource")
    : undefined;
  const sourceLine =
    data.source === "live" &&
    (seasonDone ? (
      // Between seasons (issue #177): no "updated hourly" claim, the season's end and when the next one starts.
      <p className="text-xs text-zinc-500" data-testid="season-over">
        {t(loaded.kind === "cup" ? "cupSeasonOver" : "seasonOver", { season: pageSeason(data) })}
        {nextStart && <> {t("seasonNext", { season: config.nextSeason!.season, date: nextStart })}</>}
        {ownSource && <> · {ownSource}</>}
      </p>
    ) : (
      <p className="text-xs text-zinc-500">{ownSource ?? t("liveSource")}</p>
    ));
  const pills = (latestOdds || chanceLinks.length > 0) && (
    // One row: on phones it scrolls sideways (one line in every language), from tablets up it wraps (beside the title on a desktop).
    <div className={`no-scrollbar -mx-4 flex scroll-px-4 gap-2 overflow-x-auto px-4 *:shrink-0 sm:mx-0 sm:flex-wrap sm:*:shrink sm:overflow-visible sm:px-0 ${tabbed ? "lg:justify-end" : ""}`}>
      {latestOdds && (
        <IntentLink
          href={latestReportPath(config)}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-pitch-600/40 bg-pitch-50 px-3 py-1.5 text-sm font-semibold text-pitch-800 hover:bg-pitch-100 dark:bg-pitch-900/30 dark:text-pitch-100 dark:hover:bg-pitch-900/50"
          data-testid="league-latest-odds"
        >
          <Icon name="trending-up" size={16} className="shrink-0" />
          {oddsT("leagueLink", { round: oddsT("round", { n: latestOdds }) })}
        </IntentLink>
      )}
      {chanceLinks.length > 0 && (
        // Every club's title, promotion, play-off and relegation chances: each race in the Chances view (a plain
        // anchor, so the simulator hears the hash change and opens the view).
        <ul className="flex gap-2 whitespace-nowrap sm:flex-wrap" data-testid="league-chances">
          {chanceLinks.map((c) => (
            <li key={c.outcome}>
              <a
                href={`#${chanceAnchor(c.outcome)}`}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-semibold hover:border-pitch-500 hover:bg-pitch-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-pitch-900/30"
              >
                <Icon name="chart-column" size={16} className="shrink-0 text-zinc-500" />
                {chancesT("chip", { Topic: chancesT(`Topic.${c.key}`, { name: c.name }), topic: chancesT(`topic.${c.key}`, { name: c.name }) })}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  const title = (
    <h1 className="flex items-center gap-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
      <Flag code={config.flag} width={36} />
      <span>
        {pageCopy.h1} <span className="font-semibold text-zinc-500 dark:text-zinc-400">{values.season}</span>
      </span>
    </h1>
  );
  // The league page's title row (issue #257, Jorge's mockup): the flag, the title with its season as a chip, the race
  // so far in a line (wide desktops), the data's source, and the latest odds and the races' chips on the right.
  const leader = nowLeague?.top?.[0];
  const second = nowLeague?.top?.[1];
  const shortName = (id: number) => nowTeams.find((x) => x.id === id)?.shortName ?? "";
  const heroSummary =
    tabbed && !seasonDone && leader && second && nowLeague && nowLeague.played > 0
      ? [
          seo(leader.points === second.points ? "heroSummaryLevel" : "heroSummaryClear", {
            leader: shortName(leader.teamId),
            points: leader.points,
            gap: leader.points - second.points,
            second: shortName(second.teamId),
          }),
          seo("heroSummaryLeft", { count: nowLeague.total - nowLeague.played }),
        ].join(" · ")
      : undefined;
  const chipTone = (key: string) =>
    key.startsWith("relegation") ? "lp-chip-rose" : key.startsWith("title") ? "lp-chip-amber" : "lp-chip-sky";
  const chips = (latestOdds || chanceLinks.length > 0) && (
    <div className="no-scrollbar -mx-4 flex scroll-px-4 items-center gap-1.5 overflow-x-auto px-4 *:shrink-0 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 md:justify-end">
      {latestOdds && (
        <IntentLink href={latestReportPath(config)} className="lp-chip lp-chip-pitch" data-testid="league-latest-odds">
          <Icon name="sparkles" size={12} className="shrink-0" />
          {oddsT("leagueLink", { round: oddsT("round", { n: latestOdds }) })}
        </IntentLink>
      )}
      {chanceLinks.length > 0 && (
        // Every club's title, promotion, play-off and relegation chances: each race in the Chances view (a plain
        // anchor, so the simulator hears the hash change and opens the view).
        <ul className="flex items-center gap-1.5 whitespace-nowrap sm:flex-wrap" data-testid="league-chances">
          {chanceLinks.map((c) => (
            <li key={c.outcome}>
              <a href={`#${chanceAnchor(c.outcome)}`} className={`lp-chip ${chipTone(c.key)}`}>
                <span className="lp-chip-dot" aria-hidden />
                {chancesT("chip", { Topic: chancesT(`Topic.${c.key}`, { name: c.name }), topic: chancesT(`topic.${c.key}`, { name: c.name }) })}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  const heading = tabbed ? (
    <header className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between md:gap-4" data-testid="league-heading">
      <div className="flex min-w-0 items-center gap-2.5">
        <Flag code={config.flag} width={30} />
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <h1 className="text-base font-extrabold tracking-tight sm:text-lg">
              {pageCopy.h1} <span className="lp-season">{values.season}</span>
            </h1>
            {heroSummary && (
              <span className="hidden text-xs text-zinc-500 xl:inline dark:text-zinc-400" data-testid="hero-summary">
                {heroSummary}
              </span>
            )}
          </div>
          {sourceLine && <div className="lp-source">{sourceLine}</div>}
        </div>
      </div>
      {chips}
    </header>
  ) : null;
  const nowSection = <CompetitionNow competition={config} {...(nowLeague ? { league: nowLeague } : {})} {...(nowCup ? { cup: nowCup } : {})} teams={nowTeams} lang={lang} />;
  const facts = loaded.kind === "league" ? <LeagueFactsSection league={loaded.config} locale={locale as SiteLocale} /> : null;
  const steps = (
    <section className="space-y-3">
      <h2 className="text-xl font-bold tracking-tight">{seo("howTitle", values)}</h2>
      <ol className="space-y-2">
        {(["step1", "step2", "step3"] as const).map((step, i) => (
          <li key={step} className="flex gap-3 text-sm text-zinc-600 dark:text-zinc-400">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-pitch-600 text-xs font-bold text-white">{i + 1}</span>
            <span className="pt-0.5">{seo(stepKey(step), values)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
  const faqSection = <Faq title={seo("faqTitle")} items={faq} />;
  const nowProps = { competition: config, ...(nowLeague ? { league: nowLeague } : {}), ...(nowCup ? { cup: nowCup } : {}), teams: nowTeams, lang };
  const info = tabbed ? (
    <div className="league-handbook" data-testid="league-info">
      <section className="league-guide">
        <h2>{seo("howTitle", values)}</h2>
        <ol>
          {(["step1", "step2", "step3"] as const).map((step, i) => (
            <li key={step}>
              <span><Icon name={i === 0 ? "dices" : i === 1 ? "fast-forward" : "chart-column"} size={22} /></span>
              {seo(stepKey(step), values)}
            </li>
          ))}
        </ol>
      </section>
      {loaded.kind === "league" && <LeagueFactsSection league={loaded.config} locale={locale as SiteLocale} card />}
      <div className="lp-card league-extras">
        <CompetitionNow {...nowProps} part="now" collapsible>
          <div data-testid={introTestId}><p>{introText}</p></div>
        </CompetitionNow>
        <CompetitionNow {...nowProps} part="model" collapsible />
      </div>
      <LeagueFaq title={seo("faqTitle")} items={faq} search={seo("faqSearch")} empty={seo("faqEmpty")} />
      <CompetitionNow {...nowProps} part="links" />
    </div>
  ) : null;

  // Issue #258: a cup's page is a command bar (the title, a summary line from the cup's format and the data's source,
  // beside the simulator's pill; then its views and actions) and its views: the fixtures, the chances and Info & FAQ
  // (the whole intro, "right now", how it works and the FAQ). Every view is in the server's HTML.
  const cupTabbed = loaded.kind === "cup";
  const cupSummary =
    loaded.kind === "cup"
      ? [
          seo("cupSummaryRounds", { count: loaded.config.rounds.length }),
          seo(loaded.config.rounds.some((r) => r.legs === 2) ? "cupSummaryTwoLegs" : "cupSummaryOneLeg"),
          ...(loaded.config.rounds.at(-1)?.venue ? [seo("cupSummaryFinal", { venue: loaded.config.rounds.at(-1)!.venue! })] : []),
        ].join(" · ")
      : undefined;
  // The cup's title row (Jorge's mockup): the flag, the title with its season as a chip, the format in a line (desktops)
  // and the data's source; the simulator puts its pill on the right.
  const cupHeading = cupTabbed ? (
    <header className="flex min-w-0 items-center gap-2.5" data-testid="cup-heading">
      <Flag code={config.flag} width={30} />
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <h1 className="text-base font-extrabold tracking-tight sm:text-lg">
            {pageCopy.h1} <span className="lp-season">{values.season}</span>
          </h1>
          <span className="hidden text-xs text-zinc-500 lg:inline dark:text-zinc-400" data-testid="cup-summary">
            {cupSummary}
          </span>
        </div>
        {sourceLine && <div className="lp-source">{sourceLine}</div>}
      </div>
    </header>
  ) : null;
  // The Info & FAQ view (Jorge's mockup): the cup right now with the whole intro and how FootSimu models it, the steps
  // and the related competitions on the left; the FAQ on the right (one column on phones). Each a card.
  const cupInfo = cupTabbed ? (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start" data-testid="cup-info">
      <div className="min-w-0 space-y-4">
        <CompetitionNow {...nowProps} part="now">
          <div className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300" data-testid={introTestId}>
            <p>{introText}</p>
          </div>
        </CompetitionNow>
        <CompetitionNow {...nowProps} part="model" />
        <section className="lp-card space-y-3 p-5">
          <h2 className="lp-h2">{seo("howTitle", values)}</h2>
          <ol className="space-y-2">
            {(["step1", "step2", "step3"] as const).map((step, i) => (
              <li key={step} className="flex gap-2.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-pitch-600 text-[10px] font-bold text-white">{i + 1}</span>
                <span className="pt-0.5">{seo(stepKey(step), values)}</span>
              </li>
            ))}
          </ol>
        </section>
        <CompetitionNow {...nowProps} part="links" />
      </div>
      <div className="min-w-0">
        <Faq title={seo("faqTitle")} items={faq} card />
      </div>
    </div>
  ) : null;
  // The Past Winners view (Jorge's mockup). A cup with a history file (the Copa do Brasil, issue #270): the league
  // pages' card, its seasons and the clubs that won it most, to its own page. Any other: what the cup's own Past Winners
  // page says (its history is still to come), a way back to the simulator and the page itself. Not for a cup whose
  // Past Winners are My World's only.
  const pwT = await getTranslations("PastWinners");
  const cupHistory = loaded.kind === "cup" && !loaded.config.noPastWinnersPage ? leagueWinners(config.slug) : undefined;
  const cupWinners =
    loaded.kind === "cup" && !loaded.config.noPastWinnersPage ? (
      cupHistory?.length ? (
        <PastWinners rows={packWinners(cupHistory)} card more={{ href: pastWinnersPath(config), label: pwT("seeAll") }} testId="cup-past-winners" />
      ) : (
        <section className="lp-card mx-auto max-w-2xl space-y-3 p-6 text-center sm:p-8" data-testid="cup-past-winners">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-400 dark:bg-zinc-800">
            <Icon name="trophy" size={24} />
          </span>
          <h2 className="text-base font-bold">{pwT("heading", { league: config.name, article: pastWinnersArticle(config.name, locale) })}</h2>
          <div className="rounded-xl border-2 border-dashed border-zinc-200 bg-zinc-50/60 px-4 py-8 dark:border-zinc-700 dark:bg-zinc-800/30">
            <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">{pwT("comingSoon")}</p>
            <p className="mt-1 text-xs text-zinc-400">{pwT("none")}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <a href="#fixtures" className="rounded-xl bg-pitch-600 px-4 py-2 text-xs font-semibold text-white hover:bg-pitch-700" data-testid="cup-back-to-simulator">
              {cupPageT("backToSimulator", { season: values.season })}
            </a>
            <Link href={pastWinnersPath(config)} className="text-xs font-semibold text-pitch-700 underline-offset-2 hover:underline dark:text-pitch-100" data-testid="past-winners-all">
              {pwT("seeAll")}
            </Link>
          </div>
        </section>
      )
    ) : null;

  return (
    <div className="space-y-3 sm:space-y-4" data-source={data.source}>
      <JsonLd
        data={[
          {
            "@type": "WebApplication",
            name: `${values.simulator} ${values.season}`,
            url: pageUrl,
            description: meta(META_KEYS[wording].description, values),
            applicationCategory: "GameApplication",
            applicationSubCategory: "Sports simulation",
            operatingSystem: "Web",
            inLanguage: HREFLANG[locale],
            isAccessibleForFree: true,
            offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
            about: { "@type": "SportsOrganization", name: config.name, sport: "Soccer" },
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: seo("breadcrumbHome"), item: `${SITE_URL}/${locale}` },
              { "@type": "ListItem", position: 2, name: pageCopy.h1, item: pageUrl },
            ],
          },
          faqJsonLd(faq),
          dataset,
        ]}
      />

      <nav aria-label={seo("breadcrumb")} className="text-xs text-zinc-500">
        <Link href="/" className="hover:underline">
          {seo("breadcrumbHome")}
        </Link>
        <Icon name="chevron-right" size={12} className="mx-1 inline-block align-[-1px]" />
        <span>{pageCopy.h1}</span>
      </nav>

      {summary && <SimSummary text={summary.text} />}

      {tabbed || cupTabbed ? null : (
        <header className="annual-heading space-y-1.5 sm:space-y-2">
          {title}
          {/* One intro block (#232): the league's own intro from the table's data (#225), its leader or champion, where the places
              lead, who goes down, then what to do here (the page's generic text, without the sentences the generated one repeats);
              leagues with no generated intro keep their generic text. Phones: two lines and one Read more (the whole text is
              still in the page); in full from tablets up. */}
          <ClampedIntro more={t("introReadMore")} less={t("introReadLess")} testId={introTestId}>
            {introText}
          </ClampedIntro>
          {sourceLine}
          {pills}
        </header>
      )}

      {/* The simulator's messages: a cup's or a league's (src/i18n/clientMessages.ts). */}
      <ClientMessages scope={loaded.kind === "cup" ? CUP_SCOPE : LEAGUE_SCOPE}>
        {loaded.kind === "cup" ? (
          <CupSimulator cup={clientCup(loaded.config)} data={clientCupData(loaded.config, loaded.data)} heading={cupHeading} info={cupInfo} {...(cupWinners ? { winners: cupWinners } : {})} />
        ) : loaded.data.tournaments && loaded.config.annual ? (
          // Several tournaments a season (Argentina): a switch between them and the annual table.
          <TournamentSwitch
            league={{ ...loaded.config, annual: loaded.config.annual }}
            teams={packTeams(leagueTeams, loaded.config.slug)}
            tournaments={loaded.data.tournaments}
            current={loaded.data.tournaments.find((x) => x.seasonKey === loaded.data.seasonKey)?.id ?? loaded.data.tournaments[0]!.id}
            {...(loaded.data.groups ? { groups: loaded.data.groups } : {})}
            {...(priorStrengths ? { priorStrengths } : {})}
            {...(matchParams ? { matchParams } : {})}
            {...(loaded.data.deductions ? { deductions: loaded.data.deductions } : {})}
            {...(pastWinners ? { pastWinners } : {})}
            {...(indexedMatches.length ? { indexedMatches } : {})}
            {...(loaded.config.promotionPath && loaded.data.seasonYear !== undefined ? { seasonYear: loaded.data.seasonYear } : {})}
            {...(loaded.data.promotionGames ? { promotionGames: loaded.data.promotionGames } : {})}
          />
        ) : (
          <LeagueSimulator
            league={clientLeague(loaded.config)}
            teams={packTeams(leagueTeams, loaded.config.slug)}
            fixtures={packFixtures(loaded.data.fixtures)}
            {...(loaded.data.unscheduled?.length ? { unscheduled: packFixtures(loaded.data.unscheduled) } : {})}
            seasonKey={loaded.data.seasonKey}
            season={loaded.data.season}
            {...(loaded.data.postseason ? { postseason: loaded.data.postseason } : {})}
            {...(loaded.data.groups ? { groups: loaded.data.groups } : {})}
            {...(priorStrengths ? { priorStrengths } : {})}
            {...(matchParams ? { matchParams } : {})}
            {...(external ? { externalSeeds: external.rows } : {})}
            {...(loaded.data.deductions ? { deductions: loaded.data.deductions } : {})}
            {...(loaded.data.firstPhaseIds ? { firstPhaseIds: loaded.data.firstPhaseIds } : {})}
            {...(loaded.data.fallbackOrder ? { fallbackOrder: loaded.data.fallbackOrder } : {})}
            {...(pastWinners ? { pastWinners } : {})}
            {...(winners ? { winners } : {})}
            {...(info ? { info } : {})}
            {...(heading ? { heading } : {})}
            {...(indexedMatches.length ? { indexedMatches } : {})}
            {...(projected ? { projected } : {})}
            {...(chanceRaces ? { chances: chanceRaces.node } : {})}
            {...(loaded.data.berths?.length ? { berths: { holders: loaded.data.berths, names: berthNames(loaded.config) } } : {})}
            {...(chanceRaces || latestOdds ? { gridLinks: { ...chanceRaces?.links, ...(latestOdds ? { odds: latestReportPath(config) } : {}) } } : {})}
          />
        )}
      </ClientMessages>

      {loaded.kind === "league" && tournamentSwitch && hasClubPages(loaded.config) && <ProjectedSection league={loaded.config} data={loaded.data} locale={locale as SiteLocale} />}
      {/* The tournaments' switch has no Chances view of the site's own: the races below it, as the projected table. */}
      {tournamentSwitch && chanceRaces?.node}

      {/* A reserved ad placement, below the simulator: nothing unless the slots are turned on (src/lib/adSlots.ts). */}
      <AdSlot kind="inContent" />

      {!tabbed && !cupTabbed && (
        <>
          {nowSection}
          {facts}
          <div className="grid gap-8 pt-8 lg:grid-cols-2">
            {steps}
            {faqSection}
          </div>
        </>
      )}
    </div>
  );
}
