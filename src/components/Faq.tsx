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
          <details key={item.q} className="group px-4 py-3.5 md:px-[18px] md:py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
              <h3 className="text-base">{item.q}</h3>
              <Icon name="plus" size={18} className="shrink-0 text-slate-500 transition group-open:rotate-45" />
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-zinc-400">{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
