import type { FaqItem } from "../lib/site.ts";
import { Icon } from "./Icon.tsx";

/** `card`: the league page's Info & FAQ view (issue #257 mockup): the questions in a card, small type, a chevron. */
export function Faq({ title, items, card = false }: { title: string; items: FaqItem[]; card?: boolean }) {
  if (card)
    return (
      <section aria-labelledby="faq-title" className="lp-card p-5">
        <h2 id="faq-title" className="lp-h2 mb-2">
          {title}
        </h2>
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {items.map((item, i) => (
            <details key={i} className="group py-2.5">
              <summary className="faq-q gap-2 hover:text-pitch-700 dark:hover:text-pitch-100">
                <h3 className="text-xs font-bold">{item.q}</h3>
                <Icon name="chevron-down" size={16} className="shrink-0 text-zinc-400 transition group-open:rotate-180" />
              </summary>
              <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">{item.a}</p>
            </details>
          ))}
        </div>
      </section>
    );
  return (
    <section aria-labelledby="faq-title" className="space-y-3">
      <h2 id="faq-title" className="hub-h2 font-display font-extrabold">
        {title}
      </h2>
      <div className="divide-y divide-slate-200 rounded-[14px] border border-slate-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
        {items.map((item, i) => (
          // Short classes (src/app/globals.css: .faq-*): an FAQ's every question repeats them, in the HTML and the RSC.
          <details key={i} className="group faq-item">
            <summary className="faq-q">
              <h3 className="text-base">{item.q}</h3>
              <Icon name="plus" size={18} className="faq-icon" />
            </summary>
            <p className="faq-a">{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
