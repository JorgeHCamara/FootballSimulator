import type { Metadata } from "next";
import "./odds-hub.css";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Flag } from "../../../components/Flag.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { TeamBadge } from "../../../components/TeamBadge.tsx";
import { CONTINENTS, continentOf } from "../../../config/competitions.ts";
import type { SiteLocale } from "../../../config/leagues.ts";
import { IntentLink } from "../../../components/IntentLink.tsx";
import { percent } from "../../../lib/clubText.ts";
import { latestReports } from "../../../lib/oddsPage.ts";
import { latestReportPath } from "../../../lib/oddsReports.ts";
import { dateLocale, reportText } from "../../../lib/oddsText.ts";
import { OG_LOCALE, SITE_NAME, alternates, twitterCard } from "../../../lib/site.ts";
import { reportReads } from "../../../lib/reportReads.ts";

/**
 * Every league's latest report: it changes when a new round's snapshot is deployed (the snapshots' published tag) and
 * with the leagues' data (their data tags), both of which the refresh job expires; a day at most otherwise (#219: the
 * entries it reads are kept the safety net, 24 hours with choice A, and a page follows the shortest one, so this literal
 * was six hours of rebuilds, and writes, for pages that said the same).
 */
export const revalidate = 86400;

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Odds" });
  const title = t("hubTitle");
  const description = t("hubDescription");
  return {
    title,
    description,
    alternates: alternates(locale, "/odds"),
    openGraph: { type: "website", siteName: SITE_NAME, title, description, url: `/${locale}/odds`, locale: OG_LOCALE[locale] },
    twitter: twitterCard({ title, description }),
  };
}

/** "Latest odds": every league's latest "what changed" report, by continent. */
export default async function OddsHubPage({ params }: { params: Params }) {
  const { locale } = await params;
  setRequestLocale(locale);
  reportReads("odds-hub");
  const lang = (["en", "pt", "es"].includes(locale) ? locale : "en") as SiteLocale;
  const [t, tc] = await Promise.all([getTranslations("Odds"), getTranslations("Continents")]);
  const reports = await latestReports();
  const items = await Promise.all(
    reports.map(async (loaded) => {
      const text = await reportText(loaded, lang);
      return { loaded, text };
    }),
  );
  const day = (date: string) => new Intl.DateTimeFormat(dateLocale(lang), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

  return (
    <div className="odds-hub" data-testid="odds-hub">
      <header>
        <h1>{t("hubTitle")}</h1>
        <p>{t("hubIntro")}</p>
      </header>
      {CONTINENTS.map((continent) => {
        const own = items.filter(({ loaded }) => continentOf(loaded.league.country) === continent);
        if (!own.length) return null;
        return (
          <section key={continent} className="space-y-3">
            <h2>{tc(continent)}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {own.map(({ loaded, text }) => {
                const { league, report, teams } = loaded;
                const leader = text.leader;
                const team = leader ? teams.get(leader.teamId) : undefined;
                const chance = leader?.values[report.lead.kind]?.now;
                return (
                  <li key={league.code}>
                    <IntentLink
                      href={latestReportPath(league)}
                      className="odds-preview"
                      data-testid="odds-hub-item"
                    >
                      <span className="flex items-center gap-2.5 font-bold">
                        <Flag code={league.flag} width={23} />
                        <span className="min-w-0 truncate">{league.name}</span>
                        <Icon name="arrow-right" size={18} className="ml-auto shrink-0" />
                      </span>
                      <span className="odds-preview-date">
                        {text.round} · {day(report.snapshot.date)}
                      </span>
                      {team && chance !== undefined && (
                        <span className="odds-preview-leader">
                          <TeamBadge team={team} size={24} />
                          <span className="min-w-0 flex-1 truncate">{team.shortName}</span>
                          <small>{report.lead.kind === "continental" ? text.topic(report.lead) : text.t(`category.${report.lead.kind}`)}</small>
                          <strong>{percent(chance, lang)}</strong>
                          <span aria-hidden className="odds-preview-rail"><span style={{ width: `${chance * 100}%` }} /></span>
                        </span>
                      )}
                    </IntentLink>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
