"use client";

import { useTranslations } from "next-intl";
import type { ClientCup } from "../lib/clientConfig.ts";
import { needsShootout, tieAggregate, type buildCup } from "../engine/cup.ts";
import type { ResultMap, Team, TeamId } from "../engine/types.ts";
import { TeamBadge } from "./TeamBadge.tsx";
import { Icon } from "./Icon.tsx";

/** The cup winner with its road to the final, once the final is decided (My World's cups use it too: its own module, so they don't load the cup page's simulator or its words). */
export function CupChampion({ cup, rounds, winner, predictions, teams, season }: { cup: ClientCup; rounds: ReturnType<typeof buildCup>; winner: TeamId | null; predictions: ResultMap; teams: Map<TeamId, Team>; season: string }) {
  const t = useTranslations("Cup");
  const team = winner !== null ? teams.get(winner) : undefined;
  const road = team
    ? rounds.flatMap((round) => {
        const tie = round.ties.find((x) => x.homeId === winner || x.awayId === winner);
        if (!tie) return [];
        const score = tieAggregate(tie, predictions);
        const pens = predictions[tie.shootout.id] ?? tie.shootout.result;
        const home = tie.homeId === winner;
        const opponent = teams.get(home ? tie.awayId : tie.homeId);
        const line = score ? `${home ? score.home : score.away}–${home ? score.away : score.home}${tie.legs.length === 2 ? ` ${t("onAggregate")}` : ""}` : "";
        const pensLine = pens && needsShootout(tie, predictions) ? ` (${Math.max(pens.home, pens.away)}–${Math.min(pens.home, pens.away)} ${t("onPenalties")})` : "";
        return [{ key: round.config.key, opponent, text: `${t(`round.${round.config.key}`)}: ${line} v ${opponent?.shortName ?? ""}${pensLine}` }];
      })
    : [];
  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40" data-testid="champion">
      <h2 className="font-bold">{t("champion", { title: cup.title, year: season })}</h2>
      {team ? (
        <>
          <p className="mt-2 flex items-center gap-2 rounded-lg bg-white px-3 py-2 dark:bg-zinc-900" data-testid="champion-team">
            <TeamBadge team={team} size={40} />
            <span className="text-lg font-semibold">{team.name}</span>
            <Icon name="trophy" size={24} className="ml-auto text-yellow-500" />
          </p>
          <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">{t("road")}</p>
          <ul className="mt-1 grid gap-x-4 text-sm text-zinc-700 sm:grid-cols-2 dark:text-zinc-300">
            {road.map((r) => (
              <li key={r.key} className="flex items-center gap-2">
                {r.opponent && <TeamBadge team={r.opponent} size={20} textless />}
                <span>{r.text}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{t("championPending")}</p>
      )}
    </section>
  );
}
