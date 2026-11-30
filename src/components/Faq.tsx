import type { FaqItem } from "../lib/site.ts";
import { Icon } from "./Icon.tsx";

export function Faq({ title, items }: { title: string; items: FaqItem[] }) {
  return (
    <section aria-labelledby="faq-title" className="space-y-3">
      <h2 id="faq-title" className="hub-h2 font-display font-extrabold">
        {title}
      </h2>
      <div className="divide-y divide-slate-200 rounded-[14px] border border-slate-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
        {items.map((item) => (
          // Short classes (src/app/globals.css: .faq-*): an FAQ's every question repeats them, in the HTML and the RSC.
          <details key={item.q} className="group faq-item">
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
