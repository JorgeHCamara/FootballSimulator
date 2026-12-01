"use client";

import { useEffect, useState } from "react";
import type { ImpactView } from "../lib/matchImpact.ts";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import { zoneHex } from "./zones.ts";

const card = "rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const h2 = "flex items-center gap-2 text-[17px] font-bold";
/** Each result's colour, as the prediction's bar: the home win green, the draw grey, the away win blue. */
const top = { home: "#16a34a", draw: "#a1a1aa", away: "#2563eb" } as const;
const tone = { same: "text-zinc-500 dark:text-zinc-400", better: "font-semibold text-pitch-700 dark:text-pitch-300", worse: "font-semibold text-red-600 dark:text-red-400" } as const;

/**
 * "What this result means", fetched after the page has loaded (it takes three
 * season simulations): a placeholder of its size until then, nothing if the
 * game has none or it can't be loaded.
 */
export function MatchImpact({ src, title }: { src: string; title: string }) {
  const [view, setView] = useState<ImpactView | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    fetch(src)
      .then((res) => (res.ok ? (res.json() as Promise<ImpactView | null>) : null))
      .then((v) => live && setView(v))
      .catch(() => live && setView(null));
    return () => {
      live = false;
    };
  }, [src]);
  if (view === null) return null;
  if (view === undefined)
    return (
      // As tall as the finished card with its usual two rows (about 530px on phones, 482px from tablets up), so the page doesn't jump when it arrives.
      <section className={`${card} flex min-h-[530px] flex-col gap-3 sm:min-h-[482px]`} data-testid="match-impact-loading" aria-busy="true">
        <h2 className={h2}>
          <Icon name="git-compare-arrows" size={18} className="shrink-0 text-pitch-600" />
          {title}
        </h2>
        <div className="flex-1 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800/60" />
      </section>
    );
  return (
    <section className={card} data-testid="match-impact">
      <h2 className={h2}>
        <Icon name="git-compare-arrows" size={18} className="shrink-0 text-pitch-600" />
        {title}
      </h2>
      {/* Where each club stands now, then each result: what it would make of it. */}
      <ul className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
        <li className="font-semibold text-zinc-500">{view.nowLabel}</li>
        {view.rows.map((row) => (
          <li key={row.key} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-zinc-200 px-2.5 py-1 dark:border-zinc-700" data-testid="match-impact-row" data-kind={row.kind}>
            {row.zone && <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: zoneHex(row.zone) }} />}
            <span className="min-w-0 truncate text-zinc-600 dark:text-zinc-300">{row.label}</span>
            <b className="tabular-nums">{row.now}</b>
          </li>
        ))}
      </ul>
      <div className="mt-3 space-y-2.5">
        {view.heads.map((h, i) => (
          <div key={h.key} className="rounded-lg border border-t-[3px] border-zinc-200 px-3 py-2.5 dark:border-zinc-800" style={{ borderTopColor: top[h.key] }}>
            <p className="flex h-5 min-w-0 items-center gap-2 text-sm font-semibold" data-testid="match-impact-head">
              {h.team ? (
                <TeamBadge team={h.team} size={22} />
              ) : (
                <span className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-zinc-800">
                  <Icon name="equal" size={14} />
                </span>
              )}
              <span className="min-w-0 truncate">{h.label}</span>
              <span className="ml-auto shrink-0 rounded bg-zinc-100 px-1.5 text-xs tabular-nums dark:bg-zinc-800">{h.score}</span>
            </p>
            <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-2">
              {view.rows.map(({ key, zone, label, cells }) => (
                <div key={key} className="min-w-0 leading-tight">
                  <p className="flex items-center gap-1.5 text-xs text-zinc-500">
                    {zone && <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: zoneHex(zone) }} />}
                    <span className="min-w-0 truncate">{label}</span>
                  </p>
                  <p className="text-[17px] font-bold tabular-nums">{cells[i]?.value}</p>
                  <p className={`text-[11px] tabular-nums ${tone[cells[i]?.change.tone ?? "same"]}`}>{cells[i]?.change.text}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-zinc-500">{view.note}</p>
      {view.positionNote && <p className="mt-1 text-xs text-zinc-500">{view.positionNote}</p>}
    </section>
  );
}
