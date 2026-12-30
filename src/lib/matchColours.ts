import type { Club } from "./clubRegistry.ts";

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

// Preserve paper grain and shadow detail on pure white and black shirts.
function printColour(hex?: string) {
  if (!hex || !/^#[\da-f]{6}$/i.test(hex)) return;
  if (hex.toUpperCase() === "#FFFFFF") return "#f6f3ea";
  if (hex === "#121212" || hex === "#000000") return "#24272c";
  return hex;
}

/** Prefer the away club's own change colours when two shirts are too close. */
export function matchColours(home: Club["colors"], away: Club["colors"]) {
  const first = printColour(home?.primary) ?? "#192f4c";
  const channels = rgb(first);
  const candidates = [away?.primary, away?.secondary, away?.tertiary, "#f6f3ea"];
  const second = candidates.map(printColour).find(c =>
    c && Math.hypot(...rgb(c).map((v, i) => v - channels[i]!)) >= 110);
  return [first, second ?? "#192f4c"] as const;
}

/** Choose light or dark headline ink from the relative luminance of the shirt. */
export function lightType(colour: string) {
  const luminance = rgb(colour).reduce((sum, c, i) =>
    sum + [0.2126, 0.7152, 0.0722][i]! * (c <= 10 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4), 0);
  return luminance < 0.185;
}
