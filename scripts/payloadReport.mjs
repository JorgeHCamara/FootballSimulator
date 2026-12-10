// Measures what a page carries: its HTML, the RSC flight payload inside it (the `self.__next_f.push` chunks) and the
// biggest flight lines (issue #238). A plain script: no dependencies, reads pages from a running server or from saved HTML.
//
//   node scripts/payloadReport.mjs http://localhost:3000 /en /en/premier-league      (pages of a running server)
//   node scripts/payloadReport.mjs --files out/en_premier-league.html                (saved HTML)
//
// `--top N`: how many of the biggest flight lines to list (default 5).

import { readFileSync } from "node:fs";

/** The flight payload of a page's HTML: every chunk's string, joined (what the browser's `__next_f` receives). */
export function flightOf(html) {
  const chunks = [];
  for (const m of html.matchAll(/self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g)) {
    try {
      const [kind, text] = JSON.parse(m[1]);
      if (kind === 1 && typeof text === "string") chunks.push(text);
    } catch {
      // A chunk that isn't JSON (the bootstrap one): not payload.
    }
  }
  return chunks.join("");
}

/** The numbers of one page: bytes of HTML, of flight, and the biggest flight lines (each cut to a short label). */
export function measure(html, top = 5) {
  const flight = flightOf(html);
  const lines = flight
    .split("\n")
    .map((line) => ({ bytes: Buffer.byteLength(line), label: line.slice(0, 90) }))
    .sort((a, b) => b.bytes - a.bytes);
  return { html: Buffer.byteLength(html), flight: Buffer.byteLength(flight), lines: lines.length, biggest: lines.slice(0, top) };
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

async function main(argv) {
  let top = 5;
  const args = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--top") top = Number(argv[++i]);
    else args.push(argv[i]);
  }
  const pages = [];
  if (args[0] === "--files") for (const file of args.slice(1)) pages.push([file, readFileSync(file, "utf8")]);
  else {
    const [base, ...paths] = args;
    for (const path of paths) pages.push([path, await (await fetch(`${base}${path}`)).text()]);
  }
  for (const [name, html] of pages) {
    const m = measure(html, top);
    console.log(`${name}: html ${m.html} B (${kb(m.html)}), flight ${m.flight} B (${kb(m.flight)}, ${((100 * m.flight) / m.html).toFixed(0)}% of the page), ${m.lines} lines`);
    for (const line of m.biggest) console.log(`    ${String(line.bytes).padStart(7)} B  ${line.label}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main(process.argv.slice(2));
