import { getTranslations } from "next-intl/server";
import type { SiteLocale } from "../config/leagues.ts";
import { percent } from "../lib/clubText.ts";
import type { MoverRow } from "../lib/homeHub.ts";
import type { LoadedReport } from "../lib/oddsPage.ts";
import { latestReportPath, type Category } from "../lib/oddsReports.ts";
import { Icon } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";
import { TeamBadge } from "./TeamBadge.tsx";

const capitalise = (text: string, locale: SiteLocale) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/**
 * "Biggest movers": the featured league's latest odds report's four biggest
 * changes, one per club, each chip green when it's good news for the club (a
 * relegation chance going down too) and red when it isn't; a link to the report.
 */
export async function HomeMovers({ loaded, rows, locale }: { loaded: LoadedReport; rows: MoverRow[]; locale: SiteLocale }) {
  const [t, odds, club, zones] = await Promise.all([getTranslations("Home"), getTranslations("Odds"), getTranslations("Club"), getTranslations("Zones")]);
  const { league, report, teams } = loaded;
  const round = odds("round", { n: report.snapshot.round });
  const topic = (c: Category) => capitalise(c.kind === "continental" ? zones(c.zone) : club(`topic.${c.kind}`), locale);
  return (
    <section aria-labelledby="movers-title" className="rounded-[14px] border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900" data-testid="home-movers">
      <h2 id="movers-title" className="flex items-center gap-2 text-[15px] font-bold text-slate-900 dark:text-white">
        <Icon name="trending-up" size={18} className="text-pitch-600 dark:text-green-400" />
        {t("moversTitle")}
      </h2>
      <p className="mb-2.5 mt-1 text-[12.5px] text-slate-600 dark:text-zinc-400">{t("moversSub", { league: league.name, round })}</p>
      <ul>
        {rows.map((row) => {
          const team = teams.get(row.teamId);
          if (!team) return null;
          const delta = row.delta > 0 ? `+${row.delta}` : `−${-row.delta}`;
          return (
            <li key={row.teamId} className="flex items-center gap-2.5 border-t border-slate-200 py-2.5 text-sm dark:border-zinc-800" data-testid="mover-row">
              <TeamBadge team={team} size={22} />
              <span className="min-w-0 flex-1">
                <b className="block truncate font-semibold text-slate-900 dark:text-white">{team.shortName}</b>
                <span className="block text-xs text-slate-600 dark:text-zinc-400">
                  {topic(row.category)} {percent(row.before, locale)} → {percent(row.now, locale)}
                </span>
              </span>
              <span
                className={`shrink-0 rounded-[7px] px-2 py-0.5 text-[13px] font-extrabold tabular-nums ${row.good ? "bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-200" : "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-200"}`}
                title={t(row.good ? "moverGood" : "moverBad", { club: team.shortName })}
                data-good={row.good}
              >
                {delta}
              </span>
            </li>
          );
        })}
      </ul>
      <IntentLink href={latestReportPath(league)} className="mt-2.5 flex items-center gap-1.5 text-[13.5px] font-bold text-pitch-600 hover:underline dark:text-green-400" data-testid="movers-report">
        {t("readReport", { round })}
        <Icon name="arrow-right" size={16} />
      </IntentLink>
    </section>
  );
}
