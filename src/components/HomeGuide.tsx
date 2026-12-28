"use client";

import { useMemo, useRef, useState } from "react";
import { samplePoisson } from "../engine/match.ts";
import { createRng } from "../engine/rng.ts";
import type { FaqItem } from "../lib/site.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { IntentLink } from "./IntentLink.tsx";

// Two fictional evenly matched clubs. City hosts the return leg. Reuse the
// same draws for every score, with a coin toss for penalties on aggregate ties.
function returnLegs() {
  const rng = createRng(101);
  return Array.from({ length: 10000 }, () =>
    samplePoisson(1.55, rng) - samplePoisson(1.2, rng) + (rng() < 0.5 ? -0.5 : 0.5),
  );
}

export function SimulatorGuide({ title, about, steps, leg, hint, chance }: {
  title: string;
  about: string;
  steps: [IconName, string, string][];
  leg: string;
  hint: string;
  chance: string;
}) {
  const [active, setActive] = useState(0);
  const [scores, setScores] = useState([2, 1]);
  const draws = useMemo(returnLegs, []);
  const united = Math.round(draws.filter(d => scores[0]! - scores[1]! > d).length / 100);
  return (
    <section aria-labelledby="how-title" data-testid="home-how" className="home-guide">
      <div>
        <h2 className="section-title" id="how-title">{title}</h2>
        <ol>
          {steps.map(([icon, label, body], index) => (
            <li key={icon} className={index === active ? "is-active" : ""}>
              <button type="button" aria-pressed={index === active} onClick={() => setActive(index)}><Icon name={icon} size={18} />{label}</button>
              <span><Icon name={icon} size={19} /></span>
              <div><h3>{label}</h3><p>{body}</p></div>
            </li>
          ))}
        </ol>
        <p className="guide-caption" aria-live="polite" aria-atomic="true">{steps[active]![2]}</p>
        <IntentLink href="/about" className="hub-more">{about}<Icon name="arrow-right" size={16} /></IntentLink>
      </div>
      <div className="demo-pitch">
        <h3>{leg}</h3>
        <p>{hint}</p>
        <div className="demo-score">
          {["United", "City"].map((team, i) => (
            <div key={team}>
              <strong>
                <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true">
                  <path fill="currentColor" d="M9 2a5.4 5.4 0 0 0 10 0l5 2 4 7-5 3-2-3v15H7V11l-2 3-5-3 4-7Z" />
                  <path fill="#0c0e11" d={i === 0 ? "M8 3h1a5.4 5.4 0 0 0 2 2v21H8Zm9 2q1.7-1 2-2h1v23h-3Z" : "M7 18 21 8v5L7 23Z"} />
                </svg>
                {team}
              </strong>
              <div>
                <button type="button" aria-label={team + " −1"} disabled={!scores[i]} onClick={() => setScores(scores.map((s,j) => j === i ? s-1 : s))}><Icon name="minus" size={16} /></button>
                <b key={scores[i]}>{scores[i]}</b>
                <button type="button" aria-label={team + " +1"} disabled={scores[i]! >= 10} onClick={() => setScores(scores.map((s,j) => j === i ? s+1 : s))}><Icon name="plus" size={16} /></button>
              </div>
            </div>
          ))}
        </div>
        <output aria-live="polite" aria-atomic="true">
          <b aria-label={`United ${united}%`}>{united}%</b>{chance}<b aria-label={`City ${100-united}%`}>{100-united}%</b>
        </output>
        <div className="demo-meter"><div style={{width: united + "%"}} /></div>
      </div>
    </section>
  );
}

export function HomeFaq({title, items, expand, collapse}: {
  title: string; items: FaqItem[]; expand: string; collapse: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [allOpen, setAllOpen] = useState(false);
  return (
    <section aria-labelledby="faq-title" className="home-answers">
      <div>
        <h2 id="faq-title" className="section-title">{title}</h2>
        <button className="hub-more" type="button" onClick={() => {
          list.current?.querySelectorAll("details").forEach(d => { d.open = !allOpen; });
        }}>
          <Icon name={allOpen ? "minus" : "plus"} size={16} />{allOpen ? collapse : expand}
        </button>
      </div>
      <div ref={list}>
        {items.map(({q,a}) => (
          <details key={q} onToggle={() => setAllOpen(!list.current?.querySelector("details:not([open])"))}>
            <summary className="faq-q"><h3>{q}</h3><Icon name="plus" size={18} /></summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
