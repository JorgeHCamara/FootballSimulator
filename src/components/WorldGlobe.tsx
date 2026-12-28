import { useId } from "react";
import type { WorldCountry } from "../lib/worldCountries.ts";
import { coastline, grid, places } from "./worldGlobePaths.ts";
import "./world-globe.css";

type Props = { selected: readonly WorldCountry[]; focus: WorldCountry | null };
const countries = Object.keys(places) as WorldCountry[];

/** The active route starts in another selected country if one is available. */
function route(from: WorldCountry, to: WorldCountry) {
  const a = places[from];
  const b = places[to];
  const bend = Math.min(0.32 * Math.hypot(a.x - b.x, a.y - b.y), 94);
  return `M${a.x} ${a.y} Q${(a.x + b.x) / 2 - bend} ${(a.y + b.y) / 2 - bend} ${b.x} ${b.y}`;
}

/** Illustrates the selections made in the accessible list beside the globe. */
export function WorldGlobe({ selected, focus }: Props) {
  const id = useId();
  const target = focus ?? selected.at(-1);
  const start = selected.find(c => c !== target) ?? (target === "ARG" || target === "BRA" ? "ENG" : "BRA");
  const tilt = target ? -places[target].x / 28 : 0;

  return (
    <svg className="world-globe" aria-hidden="true" focusable="false" viewBox="-245 -245 490 490" fill="none">
      <defs>
        <radialGradient id={id + "sky"}>
          <stop offset=".78" stopColor="#739ffe" stopOpacity="0" />
          <stop offset=".828" stopColor="#86c7ff" stopOpacity=".28" />
          <stop offset=".848" stopColor="#92caff" stopOpacity=".12" />
          <stop offset="1" stopColor="#638dfa" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + "sea"} cx=".64" cy=".21" r=".79">
          <stop stopColor="#253c4d" />
          <stop offset=".48" stopColor="#122133" />
          <stop offset="1" stopColor="#080f19" />
        </radialGradient>
        <radialGradient id={id + "shade"} cx=".47" cy=".32" r=".7">
          <stop offset=".25" stopColor="#060913" stopOpacity="0" />
          <stop offset="1" stopColor="#060913" stopOpacity=".8" />
        </radialGradient>
        <radialGradient id={id + "air"}>
          <stop offset=".84" stopColor="#74adff" stopOpacity="0" />
          <stop offset=".98" stopColor="#74adff" stopOpacity=".1" />
          <stop offset="1" stopColor="#b3daff" stopOpacity=".52" />
        </radialGradient>
        <radialGradient id={id + "signal"}>
          <stop stopColor="#cbff54" stopOpacity=".78" />
          <stop offset=".34" stopColor="#bef954" stopOpacity=".31" />
          <stop offset="1" stopColor="#bafa4a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + "ring"} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#c0fa4d" stopOpacity=".45" />
          <stop offset=".52" stopColor="#c3dcff" stopOpacity=".08" />
          <stop offset="1" stopColor="#daf3ff" stopOpacity=".58" />
        </linearGradient>
        <pattern id={id + "land"} patternUnits="userSpaceOnUse" width="4" height="4">
          <circle cx="2" cy="2" r="1.31" fill="#91b7d0" />
        </pattern>
        <pattern id={id + "lit"} patternUnits="userSpaceOnUse" width="4" height="4">
          <circle cx="2" cy="2" r="1.55" fill="var(--fs-lime)" />
        </pattern>
        <path id={id + "coast"} d={coastline} fillRule="evenodd" />
      </defs>

      <circle r="245" fill={`url(#${id}sky)`} />
      <ellipse rx="263" ry="67" transform="rotate(-34)" stroke={`url(#${id}ring)`} />
      <ellipse rx="238" ry="104" transform="rotate(18)" stroke="#c1dbff" strokeOpacity=".25" strokeDasharray="2 5" />
      <circle r="204" fill={`url(#${id}sea)`} />
      <g className="world-sphere" style={{ transform: `rotate(${tilt}deg)` }}>
        <path stroke="#aed9ff" strokeWidth=".85" opacity=".16" d={grid} />
        <use href={`#${id}coast`} fill="#31495c" />
        <use href={`#${id}coast`} fill={`url(#${id}land)`} />
        <circle r="204" fill={`url(#${id}shade)`} />
        <circle r="204" fill={`url(#${id}air)`} />

        <g stroke="#baf855" strokeOpacity=".5" strokeWidth=".95">
          <path d={route("BRA", "ENG")} />
          <path d={route("ARG", "ESP")} strokeDasharray="2 5" />
          <path d={route("ITA", "GER")} />
          <path d={route("GER", "ENG")} />
        </g>
        {target && <path key={start + target} className="world-flight" pathLength={1} d={route(start, target)} />}
        {countries.map(country => {
          const { x, y, shape } = places[country];
          return (
            <g key={country} className="world-location" data-on={selected.includes(country)} data-target={country === target}>
              <path className="world-region" d={shape} fill={`url(#${id}lit)`} stroke="var(--fs-lime)" strokeWidth=".8" />
              <g transform={`translate(${x} ${y})`}>
                <circle className="world-beacon" r="23" fill={`url(#${id}signal)`} />
                <circle className="world-ping" r="9" stroke="var(--fs-lime)" />
                <circle className="world-dot" r="4.5" fill="var(--fs-lime)" stroke="#121c20" strokeWidth="2" />
              </g>
            </g>
          );
        })}
      </g>
      <path d="M-263 0A263 67 0 0 0 263 0" transform="rotate(-34)" stroke={`url(#${id}ring)`} />
      <circle transform="rotate(-34)" cx="229" cy="33" r="3" fill="var(--fs-lime)" />
      <circle r="213" stroke="#afddff" strokeOpacity=".29" strokeWidth="3" strokeDasharray=".75 9.39" />
    </svg>
  );
}
