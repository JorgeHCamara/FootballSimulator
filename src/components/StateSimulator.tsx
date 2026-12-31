"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { useLocale } from "next-intl";
import type { LeagueData } from "../lib/leagueData.ts";
import { statePublication } from "../lib/statePublication.ts";
import { LeagueSimulator } from "./LeagueSimulator.tsx";

type Props = Pick<ComponentProps<typeof LeagueSimulator>, "heading" | "league" | "priorStrengths" | "matchParams"> &
  { seed: LeagueData; url: string };

export function StateSimulator({ seed, url, ...props }: Props) {
  const locale = useLocale();
  const [data, setData] = useState(seed);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let active = true;
    fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Publication unavailable");
        const next = statePublication(props.league, seed, await response.text());
        if (active) {
          setData(next);
          setFailed(false);
        }
      })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [url, seed, props.league]);

  return <div className="sim-hub" data-state-source={failed ? "fallback" : data === seed ? "seed" : "published"}>
    {failed && <p role="status" className="mb-3 text-sm">
      {locale === "pt" ? "Não foi possível atualizar os resultados. Os dados podem estar desatualizados." :
        locale === "es" ? "No se pudieron actualizar los resultados. Los datos pueden estar desactualizados." :
        "Results could not be refreshed. The schedule and scores may be out of date."}
    </p>}
    {/* The simulator selects the next unfinished round on mount. Recalculate it
        when a newer publication includes completed matchdays. */}
    <LeagueSimulator key={data.fixtures.find(f => !f.result)?.matchday ?? "playoffs"} {...props} teams={data.teams} fixtures={data.fixtures} season={data.season}
      seasonKey={data.seasonKey} groups={data.groups} postseason={data.postseason} deductions={data.deductions} />
  </div>;
}
