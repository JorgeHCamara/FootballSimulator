import "./odds-report.css";
import { OddsChange, OddsTable } from "./OddsTable.tsx";
import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "../config/leagues.ts";
import type { TeamId } from "../engine/types.ts";
import { Link } from "../i18n/navigation.ts";
import { IntentLink } from "./IntentLink.tsx";
import { percent } from "../lib/clubText.ts";
import { matchLinkRel, reportLinkRel } from "../lib/indexPolicy.ts";
import { matchPath, matchSlug } from "../lib/matchSlug.ts";
import type { LoadedReport } from "../lib/oddsPage.ts";
import { clubGames, latestReportPath, moversCardSections, reportPath, resultOfRound, type Category, type Change } from "../lib/oddsReports.ts";
import { dateLocale, reportText, type Translate } from "../lib/oddsText.ts";
import { HREFLANG, ORGANIZATION_SAME_AS, SITE_NAME, SITE_URL } from "../lib/site.ts";
import { Flag } from "./Flag.tsx";
import { Icon, ICON_SPRITE_URL, type IconName } from "./Icon.tsx";
import { JsonLd } from "./JsonLd.tsx";
import { RaceChart } from "./RaceChart.tsx";
import { ShareCardBlock } from "./ShareCardBlock.tsx";
import { ShareMenu } from "./ShareMenu.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { zoneHex } from "./zones.ts";

const card = "report-panel";

/** Keep the repeated arrows in the server-rendered mover lists small. */
const Arrow = ({ name, size }: { name: IconName; size: 11 | 12 | 14 }) => (
  <svg viewBox="0 0 24 24" aria-hidden data-icon={name} className={`icon odds-arrow-${size}`}>
    <use href={`${ICON_SPRITE_URL}#${name}`} />
  </svg>
);

/** One league's "what changed" report for a round: movers, every club's chances, the round's key game, the race so far. */
export async function OddsReportView({ loaded, locale }: { loaded: LoadedReport; locale: string }) {
  const lang = (["en", "pt", "es"].includes(locale) ? locale : "en") as SiteLocale;
  const { report, games, teams, league, latest } = loaded;
  const { t, round, season, h1, topic, race, leader, name, count, description } = await reportText(loaded, lang);
  const seo = (await getTranslations({ locale: lang, namespace: "Seo" })) as unknown as Translate;
  const pct = (share: number) => percent(share, lang);
  const previousRound = report.previous ? t("round", { n: report.previous.round }) : undefined;
  const perClub = clubGames(games);
  const path = latest ? latestReportPath(league) : reportPath(league, report.snapshot.round);
  const pageUrl = `${SITE_URL}/${locale}${path}`;
  const leaguePath = `/${league.slug}`;
  const date = new Intl.DateTimeFormat(dateLocale(lang), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${report.snapshot.date}T12:00:00Z`));

  const clubLink = (id: TeamId, label = name(id)) => {
    const page = teams.get(id)?.page;
    return page ? (
      <IntentLink href={page} className="hover:underline">
        {label}
      </IntentLink>
    ) : (
      <span>{label}</span>
    );
  };

  /** A sentence about one club's change: its result in the round, when it had one. */
  const sentence = (c: Change, category: Category) => {
    const up = (c.delta ?? 0) > 0;
    const values = { club: name(c.teamId), topic: topic(category), from: pct(c.before ?? 0), to: pct(c.now) };
    const own = perClub.get(c.teamId) ?? [];
    if (own.length === 1) {
      const g = own[0]!;
      const outcome = g.goalsFor > g.goalsAgainst ? "win" : g.goalsFor === g.goalsAgainst ? "draw" : "loss";
      const score = `${Math.max(g.goalsFor, g.goalsAgainst)}–${Math.min(g.goalsFor, g.goalsAgainst)}`;
      const result = t(`result.${outcome}${g.home ? "Home" : "Away"}`, { opponent: name(g.opponentId), score });
      return t(up ? "rise" : "fall", { ...values, result });
    }
    if (own.length === 0 && games.length) return t(up ? "riseIdle" : "fallIdle", values);
    return t(up ? "riseOther" : "fallOther", values);
  };
  const leaderSentence = leader ? t("leader", { club: name(leader.teamId), race: race(report.lead), pct: pct(leader.values[report.lead.kind]!.now) }) : "";

  // The round's key game, and each of its clubs' biggest change.
  const key = report.previous ? resultOfRound(report, games) : undefined;
  const keyHref = (() => {
    if (!key) return undefined;
    const slug = matchSlug(league, key.fixture, teams.get(key.fixture.homeId), teams.get(key.fixture.awayId));
    return slug ? matchPath(league, slug) : undefined;
  })();
  const biggest = (id: TeamId) => {
    const row = report.rows.find((r) => r.teamId === id);
    const pick = report.categories
      .map((c) => ({ c, change: row?.values[c.kind] }))
      .filter((x) => x.change?.delta)
      .sort((a, b) => Math.abs(b.change!.delta!) - Math.abs(a.change!.delta!))[0];
    return pick ? sentence(pick.change!, pick.c) : undefined;
  };
  const keyScore = key ? `${key.fixture.result!.home}–${key.fixture.result!.away}` : "";
  const keyLead = key ? t("resultLead", { home: name(key.fixture.homeId), away: name(key.fixture.awayId), score: keyScore }) : "";
  const summary = [leaderSentence, keyLead].filter(Boolean).join(" ");

  const delta = (c: Change) => c.delta === undefined ? null : c.delta === 0 ? "±0"
    : t("deltaPoints", { sign: c.delta > 0 ? "+" : "−", n: Math.abs(c.delta) });
  const categoryName = (c: Category) => (c.kind === "continental" ? topic(c) : t(`category.${c.kind}`));
  const shortNames = (await getTranslations({ locale: lang, namespace: "Odds" })).raw("short") as Record<string, string>;
  const phoneName = (c: Category) => shortNames[c.zone] ?? categoryName(c);
  const shareProps = {
    path: `/${locale}${path}`,
    imagePath: `/${locale}${path}/opengraph-image`,
    title: t("shareTitle", { h1 }),
    text: t("shareText", { round }),
    league: league.code,
    imageName: `footsimu-${league.slug}-matchday-${report.snapshot.round}.png`,
    content: "report",
  };

  const roundPath = `/${locale}${reportPath(league, report.snapshot.round)}`;
  const moversShare = moversCardSections(report).length
    ? {
        path: roundPath,
        imagePath: `${roundPath}/movers-image`,
        title: t("moversCardAlt", { league: league.name, round }),
        text: t("shareText", { round }),
        league: league.code,
        imageName: `footsimu-${league.slug}-matchday-${report.snapshot.round}-movers.png`,
        content: "movers",
      }
    : undefined;

  return (
    <div className="odds-report" data-testid="odds-report" data-round={report.snapshot.round}>
      <JsonLd
        data={[
          {
            "@type": "Article",
            headline: h1,
            description,
            datePublished: report.snapshot.date,
            dateModified: report.snapshot.date,
            inLanguage: HREFLANG[locale],
            url: pageUrl,
            mainEntityOfPage: pageUrl,
            image: `${pageUrl}/opengraph-image`,
            author: { "@type": "Organization", name: SITE_NAME, url: SITE_URL, sameAs: [...ORGANIZATION_SAME_AS] },
            publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL, sameAs: [...ORGANIZATION_SAME_AS] },
            about: { "@type": "SportsOrganization", name: league.name, sport: "Soccer", url: `${SITE_URL}/${locale}${leaguePath}` },
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: seo("breadcrumbHome"), item: `${SITE_URL}/${locale}` },
              { "@type": "ListItem", position: 2, name: league.simulatorName[lang], item: `${SITE_URL}/${locale}${leaguePath}` },
              { "@type": "ListItem", position: 3, name: h1, item: pageUrl },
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
          {league.simulatorName[lang]}
        </Link>
        <Icon name="chevron-right" size={12} className="mx-1 shrink-0" />
        <span className="truncate">{round}</span>
      </nav>

      <header className="report-hero">
        <div className="report-intro">
          <div className="report-meta">
            <Link href={leaguePath}><Flag code={league.flag} width={22} />{league.name} {season}</Link>
            {latest && <span>{t("latest")}</span>}
          </div>
          <h1>{h1.endsWith(round) ? <>{h1.slice(0, -round.length)}<em>{round}</em></> : h1}</h1>
          <p className="report-date"><Icon name="calendar-days" size={15} />{t("asOf", { date })}</p>
          {summary && <p data-testid="odds-summary">{summary}</p>}
          <div className="report-actions">
            <Link href={leaguePath} data-testid="odds-simulate"><Icon name="dices" size={18} />{t("simulate")}</Link>
            <div className="hidden sm:block"><ShareMenu {...shareProps} variant="inline" /></div>
            <div className="sm:hidden"><ShareMenu {...shareProps} variant="bar" /></div>
          </div>
        </div>
        {report.race.series.length > 0 && (
          <div className="report-podium">
            <div><Icon name="trophy" size={17} />{t("chartTitle", { race: race(report.lead) })}</div>
            {report.race.series.slice(0, 3).map(({ teamId, values }) => {
              const team = teams.get(teamId);
              const now = values.at(-1) ?? 0;
              return (
                <div className="report-contender" key={teamId}>
                  {team && <TeamBadge team={team} size={32} eager />}
                  <div>{clubLink(teamId)}<span className="report-track"><i style={{ width: `${now * 100}%` }} /></span></div>
                  <strong>{pct(now)}</strong>
                </div>
              );
            })}
          </div>
        )}
      </header>

      <nav className="report-links" aria-label={h1}>
        <a href="#movers">{t("moversTitle")}</a>
        <a href="#race">{t("chartTitle", { race: race(report.lead) })}</a>
        <a href="#clubs">{t("tableTitle")}</a>
        <a href="#reports"><Icon name="history" size={15} />{t("archiveTitle")}</a>
      </nav>

      <section id="movers" data-testid="odds-movers">
        <div className="report-section-title">
          <h2>{t("moversTitle")}</h2>
          {previousRound && !report.modelChange && <p>{t("moversNote", { round: previousRound })}</p>}
        </div>
        {!report.previous ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("firstReport")}</p>
        ) : report.modelChange ? (
          // The previous report is another model's: its chances aren't comparable with these.
          <div className={`${card} flex gap-3`} data-testid="odds-model-change">
            <Icon name="info" size={20} className="mt-0.5 shrink-0 text-pitch-700 dark:text-pitch-300" />
            <div className="space-y-1">
              <p className="text-sm font-semibold">{t("modelChangeTitle")}</p>
              <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{t("modelChange", { previous: previousRound ?? "" })}</p>
            </div>
          </div>
        ) : (
          <>
            <div className="report-movements">
              {report.movers.map((m) => {
                const sentences = [m.up[0] && sentence(m.up[0], m.category), m.down[0] && sentence(m.down[0], m.category)].filter(Boolean);
                const list = (changes: Change[], dir: "up" | "down") => (
                  <div className="report-direction">
                    <p>
                      <Arrow name={dir === "up" ? "trending-up" : "trending-down"} size={14} />
                      {t(dir)}
                    </p>
                    {changes.length ? (
                      <ul className="report-mover-list">
                        {changes.map((c) => {
                          const team = teams.get(c.teamId);
                          return (
                            <li key={c.teamId} className="odds-mover" data-testid="odds-mover">
                              {team && <TeamBadge team={team} size={22} />}
                              <span className="odds-mover-club">{clubLink(c.teamId)}</span>
                              <span className="odds-from">
                                {pct(c.before ?? 0)}
                                <Arrow name="arrow-right" size={11} />
                                <span className="odds-to">{pct(c.now)}</span>
                              </span>
                              <OddsChange change={c.delta ?? 0} text={delta(c)} relegation={m.category.kind === "relegation"} />
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="text-xs text-zinc-500">–</p>
                    )}
                  </div>
                );
                return (
                  <div key={m.category.kind} className={card} data-testid="odds-category" data-kind={m.category.kind}>
                    <h3 className="report-category">
                      <Icon name={m.category.kind === "title" ? "trophy" : m.category.kind === "relegation" ? "arrow-down" : m.category.kind === "promotion" ? "arrow-up" : "globe"} size={19} />
                      {categoryName(m.category)}
                    </h3>
                    {/* Up, then down: each club's name with room to show in full. */}
                    <div className="report-lists">
                      {list(m.up, "up")}
                      {list(m.down, "down")}
                    </div>
                    <details>
                      <summary>{t("explanation")}<Icon name="chevron-down" size={15} /></summary>
                      <p data-testid="odds-sentences">
                        {sentences.length ? sentences.join(" ") : t("noMoves")}
                        {m.category.kind === report.lead.kind && leaderSentence ? ` ${leaderSentence}` : ""}
                      </p>
                    </details>
                  </div>
                );
              })}
            </div>
            {/* The round's biggest-movers card (cached by its round), to share or download. */}
            {moversShare && (
              <ShareCardBlock
                title={t("moversShareTitle")}
                body={t("moversShareBody")}
                alt={t("moversCardAlt", { league: league.name, round })}
                share={moversShare}
                testId="odds-movers-share"
              />
            )}
          </>
        )}
      </section>

      <div className="report-analysis">
        <section id="race" data-testid="odds-race">
          <h2 className="text-xl font-bold tracking-tight">{t("chartTitle", { race: race(report.lead) })}</h2>
          <div className={card}>
            <RaceChart
              rounds={report.race.rounds}
              series={report.race.series.map((s) => ({ name: name(s.teamId), values: s.values }))}
              locale={lang}
              modelChanges={report.race.modelChanges}
              labels={{ round: t("chartRound"), table: t("chartTable"), caption: t("chartNote", { topic: topic(report.lead) }), modelChange: t("chartModelChange") }}
            />
            <p className="mt-3 text-xs text-zinc-500">
              {t("chartNote", { topic: topic(report.lead) })}
              {report.race.modelChanges.length ? ` ${t("chartModelNote", { round: t("round", { n: report.race.modelChanges.at(-1)! }) })}` : ""}
            </p>
          </div>
        </section>

        {report.previous && !report.modelChange && (
          <section data-testid="odds-result">
            <h2 className="text-xl font-bold tracking-tight">{t("resultTitle")}</h2>
            <div className={card}>
              {key ? (
                <>
                  {/* Name, crest, score, crest, name. */}
                  <div className="report-score">
                    <span className="flex min-w-0 items-center justify-end gap-2 text-right">
                      <span className="min-w-0 break-words text-sm font-bold sm:text-base">{clubLink(key.fixture.homeId, teams.get(key.fixture.homeId)?.name ?? "")}</span>
                      {teams.get(key.fixture.homeId) && <TeamBadge team={teams.get(key.fixture.homeId)!} size={44} />}
                    </span>
                    <span className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xl font-extrabold tabular-nums dark:bg-zinc-800" data-testid="odds-result-score">
                      {keyScore}
                    </span>
                    <span className="flex min-w-0 items-center gap-2">
                      {teams.get(key.fixture.awayId) && <TeamBadge team={teams.get(key.fixture.awayId)!} size={44} />}
                      <span className="min-w-0 break-words text-sm font-bold sm:text-base">{clubLink(key.fixture.awayId, teams.get(key.fixture.awayId)?.name ?? "")}</span>
                    </span>
                  </div>
                  <p className="report-result-text">
                    {[biggest(key.fixture.homeId), biggest(key.fixture.awayId)].filter(Boolean).join(" ")}
                  </p>
                  {keyHref && (
                    <IntentLink href={keyHref} rel={matchLinkRel(key!.fixture.utcDate)} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-pitch-700 hover:underline dark:text-pitch-300" data-testid="odds-result-link">
                      <Icon name="chart-column" size={16} />
                      {t("matchPreview")}
                    </IntentLink>
                  )}
                  <p className="mt-2 text-xs text-zinc-500">{t("resultNote")}</p>
                </>
              ) : (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("resultNone")}</p>
              )}
            </div>
          </section>
        )}
      </div>

      <section id="clubs" data-testid="odds-table">
        <h2>{t("tableTitle")}</h2>
        <div className={card}>
          <OddsTable
            labels={{ position: t("position"), club: t("club"), points: t("points") }}
            categories={report.categories.map((c) => ({
              name: categoryName(c), short: phoneName(c), color: zoneHex(c.zone), relegation: c.kind === "relegation",
            }))}
            rows={report.rows.map((row) => ({
              position: row.position,
              points: row.points,
              team: teams.get(row.teamId),
              values: report.categories.map((c) => {
                const v = row.values[c.kind]!;
                return { now: v.now, label: pct(v.now), change: v.delta ?? 0, text: delta(v) };
              }),
            }))}
          />
        </div>
        <p className="text-xs text-zinc-500">
          {previousRound && !report.modelChange ? t("tableNote", { round, count, previous: previousRound }) : t("tableNoteFirst", { round, count })}
        </p>
      </section>

      <section id="reports" data-testid="odds-archive">
        <h2 className="text-xl font-bold tracking-tight">{t("archiveTitle")}</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {[...report.all].reverse().map((s) => {
            const current = s.round === report.snapshot.round;
            // Out of search but the indexable rounds (none today): nofollow, the link itself unchanged (#290).
            const rel = reportLinkRel({ round: s.round, latestRound: loaded.latestRound, first: s.round === report.all[0]?.round });
            const day = new Intl.DateTimeFormat(dateLocale(lang), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${s.date}T12:00:00Z`));
            return (
              <li key={s.round}>
                <IntentLink
                  href={reportPath(league, s.round)}
                  rel={rel}
                  aria-current={current ? "page" : undefined}
                  className={current ? "odds-round odds-round-current" : "odds-round"}
                >
                  <span className="font-semibold">{t("round", { n: s.round })}</span>
                  <span className="text-xs text-zinc-500">{day}</span>
                </IntentLink>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

