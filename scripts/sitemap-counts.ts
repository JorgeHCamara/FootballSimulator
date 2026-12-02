// The sitemap's addresses by page type and language: fetches /sitemap.xml (an index of pieces) and every piece,
// and prints how many of each kind of page search engines are pointed at (src/lib/indexPolicy.ts decides which).
// For a before/after when the index policy changes.
//
//   npm run sitemap:counts                         https://footsimu.com
//   npm run sitemap:counts -- http://localhost:3000
//   npm run sitemap:counts -- --by-league          …and each league's club pages and latest report (English), to see
//                                                   which leagues a settled season took out (src/lib/indexPolicy.ts)

const base = (process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "https://footsimu.com").replace(/\/$/, "");

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "user-agent": "footsimu-sitemap-counts" } });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.text();
}

/** A page's type, from its path without the locale. */
export function pageType(path: string): string {
  if (path === "") return "home";
  if (/\/team\/[^/]+\/chances\//.test(path)) return "club chance";
  if (/\/team\/[^/]+$/.test(path)) return "club";
  if (/\/match\//.test(path)) return "match";
  if (/\/odds\/matchday-\d+$/.test(path)) return "odds round";
  if (/^\/odds$/.test(path)) return "odds hub";
  if (/^\/[^/]+\/odds$/.test(path)) return "odds latest";
  if (/\/chances\//.test(path)) return "league chance";
  if (/\/past-winners$/.test(path)) return "past winners";
  if (/^\/(about|privacy|contact|quiz|my-world)$/.test(path)) return "site page";
  if (/^\/[^/]+$/.test(path)) return "league or cup";
  return "other";
}

const index = await get(`${base}/sitemap.xml`);
const locs = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
const pieces = index.includes("<sitemapindex") ? locs.map((loc) => `${base}${new URL(loc).pathname}`) : [`${base}/sitemap.xml`];
const counts = new Map<string, Map<string, number>>();
const locales = new Set<string>();
let total = 0;
/** English club pages and latest reports by league slug (--by-league). */
const byLeague = new Map<string, { club: number; odds: number }>();
for (const url of pieces) {
  const text = url === `${base}/sitemap.xml` ? index : await get(url);
  for (const [, loc] of text.matchAll(/<url>\s*<loc>([^<]+)<\/loc>/g)) {
    const [, locale = "", path = ""] = /^\/([^/]+)(.*)$/.exec(new URL(loc!).pathname) ?? [];
    const type = pageType(path);
    locales.add(locale);
    const byLocale = counts.get(type) ?? new Map<string, number>();
    byLocale.set(locale, (byLocale.get(locale) ?? 0) + 1);
    counts.set(type, byLocale);
    total++;
    if (locale === "en" && (type === "club" || type === "odds latest")) {
      const slug = path.split("/")[1]!;
      const row = byLeague.get(slug) ?? { club: 0, odds: 0 };
      if (type === "club") row.club++;
      else row.odds++;
      byLeague.set(slug, row);
    }
  }
}
const langs = [...locales].sort();
console.log(["type".padEnd(16), ...langs.map((l) => l.padStart(6)), "all".padStart(7)].join(" "));
for (const [type, byLocale] of [...counts].sort((a, b) => a[0].localeCompare(b[0]))) {
  const all = [...byLocale.values()].reduce((a, b) => a + b, 0);
  console.log([type.padEnd(16), ...langs.map((l) => String(byLocale.get(l) ?? 0).padStart(6)), String(all).padStart(7)].join(" "));
}
console.log(`\n${total} addresses in ${pieces.length} sitemap(s) at ${base}.`);
if (process.argv.includes("--by-league")) {
  console.log(`\n${"league (en)".padEnd(28)} ${"clubs".padStart(6)} ${"odds".padStart(5)}`);
  for (const [slug, row] of [...byLeague].sort((a, b) => a[0].localeCompare(b[0]))) console.log(`${slug.padEnd(28)} ${String(row.club).padStart(6)} ${String(row.odds).padStart(5)}`);
}
