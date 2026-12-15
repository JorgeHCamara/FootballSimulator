"use client";

import { useState } from "react";
import type { FaqItem } from "../lib/site.ts";
import { Icon } from "./Icon.tsx";

const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function LeagueFaq({ items, title, search, empty }: { items: FaqItem[]; title: string; search: string; empty: string }) {
  const [query, setQuery] = useState("");
  const term = normalize(query);
  const matches = items.filter(({ q, a }) => normalize(q + " " + a).includes(term));
  return (
    <section className="lp-card league-faq" aria-labelledby="faq-title">
      <header>
        <h2 id="faq-title" className="lp-h2">{title}</h2>
        <label>
          <Icon name="search" size={16} />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={search} placeholder={search} />
          <span role="status">{matches.length}/{items.length}</span>
        </label>
      </header>
      {matches.length === 0 && <p>{empty}</p>}
      {matches.map(({ q, a }) => (
        <details key={q}>
          <summary><h3>{q}</h3><Icon name="plus" size={18} /></summary>
          <p>{a}</p>
        </details>
      ))}
    </section>
  );
}
