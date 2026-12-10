import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { packHistory } from "../lib/projectedPack.ts";
import type { LeagueConfig, SiteLocale, ZoneKind } from "../config/leagues.ts";
import type { LeagueData } from "../lib/leagueData.ts";
import { dateLocale } from "../lib/oddsText.ts";
import { projectedHistory } from "../lib/projected.ts";
import { ProjectedTable } from "./ProjectedTable.tsx";

/** "Projected final table": the most likely final table now and after each round of the season (domestic leagues). */
export async function ProjectedSection({ league, data, locale }: { league: LeagueConfig; data: LeagueData; locale: SiteLocale }) {
  return (await projectedSlot({ league, data, locale }))?.node ?? null;
}

/**
 * The same section, for the league simulator to place in its own views (Projected, Round by round): the node,
 * and whether it has more than one entry (a round-by-round grid). Null when the league has no projected table.
 */
export async function projectedSlot({ league, data, locale, card = false }: { league: LeagueConfig; data: LeagueData; locale: SiteLocale; card?: boolean }): Promise<{ node: ReactNode; rounds: boolean } | null> {
  const history = await projectedHistory(league, data).catch((error: unknown) => {
    console.warn(`${league.code}: no projected table:`, error);
    return undefined;
  });
  if (!history) return null;
  const [t, tOdds, tz] = await Promise.all([getTranslations("Projected"), getTranslations("Odds"), getTranslations("Zones")]);
  const day = new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "short", timeZone: "UTC" });
  const entryNames = history.entries.map((e) =>
    e.round !== undefined
      ? { full: `${tOdds("round", { n: e.round })}${e.date ? ` · ${day.format(new Date(`${e.date}T12:00:00Z`))}` : ""}`, short: String(e.round) }
      : { full: t("latestPlayed", { n: e.played }), short: t("latestShort") },
  );
  const zones = Object.fromEntries([...new Set(history.zones.map((z) => z.kind))].map((kind) => [kind, tz(kind)])) as Partial<Record<ZoneKind, string>>;
  const tableNames = Object.fromEntries(history.tables.flatMap((x) => (x.name ? [[x.id, x.name[locale]]] : [])));
  const keys = ["previous", "next", "pick", "place", "club", "table", "tableTitle", "points", "pointsTitle", "chance", "chanceTitle", "change", "changeTitle", "up", "down", "same", "historyTitle", "historyNote", "modelChange", "modelChangeNote", "chartTitle", "chartNote", "climber", "faller", "sinceBefore", "moversTitle", "avgPoints"] as const;
  // "{n}" stays for the component to fill in.
  const labels = { ...Object.fromEntries(keys.map((k) => [k, k === "up" || k === "down" || k === "avgPoints" ? t(k, { n: "{n}" }) : t(k)])), tableNames, zones } as Parameters<typeof ProjectedTable>[0]["labels"];
  const title = t(history.scope === "annual" ? "titleAnnual" : "title");
  const intro = t("intro", { count: new Intl.NumberFormat(locale).format(history.iterations) });
  const teams = data.teams.map((t) => ({ id: t.id, name: t.name, shortName: t.shortName, tla: t.tla, ...(t.crest ? { crest: t.crest } : {}), ...(t.page ? { page: t.page } : {}) }));
  // The league page (issue #257 mockup): the heading in the table's card, every part a card.
  if (card) {
    const node = (
      <section data-testid="projected">
        <ProjectedTable
          history={packHistory(history)}
          teams={teams}
          entryNames={entryNames}
          labels={labels}
          locale={locale}
          card={{
            heading: (
              <>
                <h2 className="lp-h2">{title}</h2>
                <p className="lp-sub">{intro}</p>
              </>
            ),
          }}
        />
      </section>
    );
    return { node, rounds: history.entries.length > 1 };
  }
  const node = (
    <section className="space-y-3 pt-4" data-testid="projected">
      {/* Its parts (data-part), shown by the simulator's views: the heading and table in Projected, the grid in Round by round. */}
      <div className="space-y-1" data-part="intro">
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        <p className="max-w-3xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">{intro}</p>
      </div>
      {/* Packed, and only what it shows of each club: the same table, far fewer bytes (src/lib/projectedPack.ts). */}
      <ProjectedTable
        history={packHistory(history)}
        teams={teams}
        entryNames={entryNames}
        labels={labels}
        locale={locale}
      />
    </section>
  );
  return { node, rounds: history.entries.length > 1 };
}
