import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Inter, bundled (src/assets/fonts, SIL Open Font License): next/og needs the font files themselves. */
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 600 | 700 | 800; style: "normal" }[]> | null = null;
export function interFonts() {
  fonts ??= Promise.all(
    ([400, 600, 700, 800] as const).map(async (weight) => ({
      name: "Inter",
      data: await readFile(join(process.cwd(), `src/assets/fonts/Inter-${weight}.woff`)),
      weight,
      style: "normal" as const,
    })),
  );
  return fonts;
}
