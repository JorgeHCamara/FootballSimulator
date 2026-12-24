import { Icon } from "./Icon.tsx";

/** The league page's citeable two-sentence simulation summary, in the server HTML. */
export function SimSummary({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm leading-relaxed text-zinc-700 sm:px-4 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300" data-testid="sim-summary">
      <Icon name="dices" size={16} className="mt-0.5 shrink-0 text-pitch-700 dark:text-pitch-100" />
      <span>{text}</span>
    </p>
  );
}
