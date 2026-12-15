"use client";

import { useState } from "react";

interface Props {
  start: number;
  /** Visible share (hidden under 5%), relative bar height and optional qualification zone colour. */
  places: readonly (readonly [string, string, string])[];
  label: string;
  titles: readonly string[];
}

export function DistChart({ start, places, label, titles }: Props) {
  const [active, setActive] = useState(() => Math.max(0, places.findIndex(([, height]) => height === "100%")));
  const sparse = places.length > 20;
  return (
    <div className="finish-chart" role="group" aria-label={label}>
      <output>{titles[active]}</output>
      <div className="finish-columns">
        {places.map(([pct, height, color], i) => (
          <button
            key={i}
            type="button"
            className="dist-col"
            title={titles[i]}
            aria-label={titles[i]}
            aria-pressed={i === active}
            tabIndex={i === active ? 0 : -1}
            onFocus={() => setActive(i)}
            onClick={() => setActive(i)}
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse") setActive(i);
            }}
            onKeyDown={(event) => {
              const target = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: places.length - 1 }[event.key];
              if (target === undefined) return;
              event.preventDefault();
              event.currentTarget.parentElement?.querySelectorAll("button")[target]?.focus();
            }}
          >
            {pct && <span className="dist-pct">{pct}</span>}
            <span className={color ? "dist-bar" : "dist-bar dist-bar-plain"} style={{ height, ...(color ? { background: color } : {}) }} />
          </button>
        ))}
      </div>
      <div className="finish-axis" aria-hidden="true">
        {places.map((_, i) => (
          <span key={i} className={sparse && (i + 1) % 5 !== 0 && i !== 0 ? "dist-n dist-n-sparse" : "dist-n"}>
            {start + i + 1}
          </span>
        ))}
      </div>
    </div>
  );
}
