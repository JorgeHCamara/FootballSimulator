"use client";

import { useTranslations } from "next-intl";
import { useLayoutEffect, useRef, useState } from "react";
import type { Zone } from "../config/leagues.ts";
import type { TeamId } from "../engine/types.ts";
import { Icon } from "./Icon.tsx";

const RELEGATION = new Set(["relegation", "relegationPlayoff"]);
const UEFA = new Set(["championsLeague", "championsLeagueQualifying", "europaLeague", "conferenceLeague", "conferenceLeaguePlayoff"]);
const CONTINENTAL = new Set(["libertadores", "libertadoresQualifying", "sudamericana", "aclElite", "aclEliteQualifying", "aclTwo", "gulfClub"]);
const PROMOTION = new Set(["promotion", "promotionPlayoff", "promotionFinal", "promotionContention"]);
/** Letters and digits only, without accents ("Atlético" finds "atletico"). */
const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Shared filters, comparison controls and position transitions for live and saved tables. */
export function useStandings<Row extends { position: number }>(
  rows: Row[],
  zones: readonly Zone[],
  clubOf: (row: Row) => { id: TeamId; name: string; shortName: string },
  comparison?: { active: boolean; toggle: (real: boolean) => void },
  jump?: () => void,
) {
  const t = useTranslations("Simulator");
  const [filter, setFilter] = useState<"all" | "top" | "bottom">("all");
  const [query, setQuery] = useState("");
  const size = rows.length;
  // The top places' filter: the zones from first place down (Europe, the continent, promotion), as one range.
  const upper = zones
    .filter((z) => !RELEGATION.has(z.kind) && !["splitRelegation", "relegationPlayouts", "qualificationGroup", "eliminated"].includes(z.kind))
    .sort((x, y) => x.from - y.from);
  const topTo = upper.reduce((max, z) => (z.from <= max + 1 ? Math.max(max, z.to) : max), 0);
  const topLabel =
    topTo > 0 && topTo < size
      ? upper.every((z) => UEFA.has(z.kind))
        ? t("filterEurope", { to: topTo })
        : upper.every((z) => CONTINENTAL.has(z.kind))
          ? t("filterContinental", { to: topTo })
          : upper.every((z) => PROMOTION.has(z.kind))
            ? t("filterPromotion", { to: topTo })
            : t("filterTop", { to: topTo })
      : null;
  const bottomCount = size >= 12 ? 6 : Math.ceil(size / 3);
  const q = fold(query.trim());
  const shown = rows.filter((row) => {
    if (filter === "top" && row.position > topTo) return false;
    if (filter === "bottom" && row.position <= size - bottomCount) return false;
    if (q) {
      const team = clubOf(row);
      if (!fold(team.name).includes(q) && !fold(team.shortName).includes(q)) return false;
    }
    return true;
  });
  const filters = [
    { id: "all" as const, label: t("filterAll", { count: size }) },
    ...(topLabel ? [{ id: "top" as const, label: topLabel }] : []),
    { id: "bottom" as const, label: t("filterBottom", { count: bottomCount }) },
  ];
  const body = useRef<HTMLTableSectionElement>(null);
  const previous = useRef(new Map<TeamId, number>());
  useLayoutEffect(() => {
    const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    shown.forEach((row, i) => {
      const old = previous.current.get(clubOf(row).id);
      if (animate && old !== undefined && old !== i) {
        body.current?.rows[i]?.animate([{ transform: `translateY(${(old - i) * 100}%)`, opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "ease-out" });
      }
    });
    previous.current = new Map(shown.map((row, i) => [clubOf(row).id, i]));
  }, [shown]);
  const controls = (
    <>
      <div className="desk-table-head">
        <h2>{t("standingsHeading")}</h2>
        {comparison && <div className="lp-seg" data-testid="table-comparison">
          <button type="button" aria-pressed={comparison.active} onClick={() => comparison.toggle(true)}>{t("actualTable")}</button>
          <button type="button" aria-pressed={!comparison.active} onClick={() => comparison.toggle(false)}>{t("mySimulation")}</button>
        </div>}
        {jump && <button type="button" className="desk-jump" onClick={jump}>{t("jumpFixtures")} ↓</button>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
        <div className="lp-seg" role="group" aria-label={t("filterTable")} data-testid="zone-filter">
          {filters.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} className="lp-seg-btn" onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        <label className="relative w-full sm:w-44">
          <span className="sr-only">{t("filterClub")}</span>
          <Icon name="search" size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("filterClubPlaceholder")}
            className="lp-input w-full pl-8"
            data-testid="club-filter"
          />
        </label>
      </div>
    </>
  );
  return { shown, body, controls };
}
