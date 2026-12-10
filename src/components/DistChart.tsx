"use client";

/**
 * A club's finishing positions, a column per place (issue #254: its first eight on the overview, every place under
 * Projections). Drawn here from each place's text, height and colour, so the page's RSC data carries no markup for
 * the two charts: `places` is [share as shown ("67%", "" under 5%), bar height ("100%"), zone colour or ""], from 1st.
 */
export function DistChart({ places, label, titles }: { places: readonly (readonly [string, string, string])[]; label: string; titles: readonly string[] }) {
  const sparse = places.length > 20;
  return (
    <>
      <div className="flex h-36 items-end gap-px sm:gap-1" role="img" aria-label={label}>
        {places.map(([pct, height, color], i) => (
          <div key={i} className="dist-col" title={titles[i]}>
            {pct && <span className="dist-pct">{pct}</span>}
            <div className={color ? "dist-bar" : "dist-bar dist-bar-plain"} style={{ height, ...(color ? { background: color } : {}) }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-px border-t border-zinc-200 pt-1 sm:gap-1 dark:border-zinc-700">
        {places.map((_, i) => (
          <span key={i} className={sparse && (i + 1) % 5 !== 0 && i !== 0 ? "dist-n dist-n-sparse" : "dist-n"}>
            {i + 1}
          </span>
        ))}
      </div>
    </>
  );
}
