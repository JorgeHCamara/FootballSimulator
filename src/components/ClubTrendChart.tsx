"use client";

import { useState } from "react";
import type { SiteLocale } from "../config/leagues.ts";
import { percent } from "../lib/clubText.ts";

interface Props {
  id: string;
  locale: SiteLocale;
  rounds: string[];
  lines: { label: string; color: string; values: number[] }[];
}

export function ClubTrendChart({ id, locale, rounds, lines }: Props) {
  const last = rounds.length - 1;
  const [selected, setSelected] = useState(last);
  const [hover, setHover] = useState<number>();
  const [hidden, setHidden] = useState<number[]>([]);
  const index = Math.min(hover ?? selected, last);
  const x = (i: number) => (i / last) * 100;
  const y = (value: number) => 5 + (1 - value) * 90;
  const values = lines.map(line => percent(line.values[index]!, locale));

  return (
    <>
      <div className="club-history relative mt-2 rounded-lg">
        <div className="relative mx-1.5 h-7 text-xs font-bold">
          <span className="absolute whitespace-nowrap rounded-md bg-emerald-100 px-2 py-1 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-200"
            style={{ left: `${x(index)}%`, transform: `translateX(-${x(index)}%)` }}>
            {rounds[index]}
          </span>
        </div>
        <div className="relative mx-1.5 h-32 sm:h-40">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full" aria-hidden="true">
            <path d="M0 5H100M0 95H100" className="trend-grid" vectorEffect="non-scaling-stroke" />
            <path d="M0 50H100" className="trend-grid" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
            {lines.map((line, i) => !hidden.includes(i) && (
              <polyline key={i} points={line.values.map((value, j) => `${x(j)},${y(value)}`).join(" ")}
                fill="none" stroke={line.color} strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          <div className="absolute inset-y-0 w-px bg-current opacity-40" style={{ left: `${x(index)}%` }} />
          {lines.map((line, i) => !hidden.includes(i) && (
            <span key={i} className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white"
              style={{ background: line.color, left: `${x(index)}%`, top: `${y(line.values[index]!)}%` }} />
          ))}
        </div>
        <input type="range" min={0} max={last} value={index}
          aria-labelledby={`${id}-h`}
          aria-valuetext={[rounds[index], ...lines.flatMap((line, i) => hidden.includes(i) ? [] : [`${line.label} ${values[i]}`])].join(", ")}
          className="absolute inset-0 h-full w-full cursor-crosshair opacity-0"
          onPointerMove={event => {
            if (event.pointerType !== "mouse" || event.buttons) return;
            const rect = event.currentTarget.getBoundingClientRect();
            setHover(Math.round(last * Math.max(0, Math.min(1, (event.clientX - rect.left - 6) / (rect.width - 12)))));
          }}
          onPointerLeave={() => setHover(undefined)}
          onPointerDown={() => { if (hover !== undefined) setSelected(hover); setHover(undefined); }}
          onChange={event => { setHover(undefined); setSelected(event.currentTarget.valueAsNumber); }}
          onKeyDown={event => { if (event.key === "Escape") { setHover(undefined); setSelected(last); } }}
        />
      </div>
      <ul id={`${id}-legend`} className="trend-legend">
        {lines.map((line, i) => (
          <li key={i}>
            <label>
              <input type="checkbox" id={`${id}-line-${i}`} checked={!hidden.includes(i)} className="sr-only"
                onChange={() => setHidden(prev => prev.includes(i) ? prev.filter(v => v !== i) : [...prev, i])} />
              <i style={{ background: line.color }} />
              <b>{line.label}</b>
              <span className="text-zinc-700 dark:text-zinc-200">{values[i]}</span>
            </label>
          </li>
        ))}
      </ul>
    </>
  );
}
