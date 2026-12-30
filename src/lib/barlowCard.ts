import { readFile } from "node:fs/promises";
import { join } from "node:path";

let display: Promise<Buffer> | undefined;
export function barlowFont() {
  return display ??= readFile(join(process.cwd(), "src/assets/type/barlow-condensed-card.woff"));
}

// Advance widths of the self-hosted Barlow Condensed 800 face, in thousandths
// of an em. Fit the full name, including accents, instead of truncating clubs.
const advances = [508,477,470,480,441,427,473,483,235,462,505,437,558,522,479,474,467,481,454,485,480,506,707,490,492,419];
export function displayUnits(text: string) {
  return [...text.toUpperCase().normalize("NFD").replace(/\p{M}/gu, "")].reduce((n, c) =>
    n + (c === " " ? 200 : advances[c.charCodeAt(0) - 65] ?? 490), 0);
}
