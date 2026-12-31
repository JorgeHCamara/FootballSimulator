import { clubById } from "../../../lib/clubRegistry.ts";

// Some third-tier clubs lack registry colours. Extra second divisions use Fan Leagues IDs.
// Colours follow their local badges, including the parent clubs for B teams.
const extra: Record<number, string> = {
  64052: "#FFCC00", 20164: "#BB1122", 40387: "#0077BB", 63524: "#171717",
  20062: "#851535", 20038: "#881133", 59879: "#171717",
  21918: "#008749", 20017: "#0099DD", 20039: "#CC1111",
  20065: "#FFCC00", 20379: "#008749",
  901000001: "#121212", 901000002: "#D71920", 901000003: "#0077BB", 901000004: "#DD0011",
  901000005: "#EE2222", 901000006: "#FFBB22", 901000007: "#DD3322", 901000008: "#0055B8",
  901000009: "#008749",
  901000101: "#EE2233", 901000102: "#661122", 901000103: "#BB1122", 901000104: "#117744",
  901000105: "#DD0000", 901000106: "#009955", 901000107: "#EEEE00", 901000108: "#EE3322",
  901000109: "#008833", 901000110: "#EECC33", 901000111: "#AA1122", 901000112: "#882266",
  901000113: "#222222", 901000114: "#99DDDD", 901000115: "#118844", 901000116: "#CC0000",
  901000117: "#0044BB", 901000118: "#DD0022", 901000119: "#CC0000", 901000120: "#EE1111",
  901000201: "#115599", 901000202: "#EEEE00", 901000203: "#006633", 901000204: "#663377",
  901000205: "#114477", 901000206: "#006633", 901000207: "#121212", 901000208: "#77CCEE",
  901000209: "#222255", 901000210: "#009933", 901000211: "#BB0011", 901000212: "#FF1100",
  901000213: "#DD2222", 901000214: "#00AAEE",
};

export function clubColours(id: number) {
  const primary = clubById(id)?.colors?.primary ?? extra[id];
  if (!primary) return;
  const rgb = [1, 3, 5].map(i => parseInt(primary.slice(i, i + 2), 16));
  // Lighten dark shirt colours until the headline contrasts with the dark photo.
  const luminance = (channels: number[]) => channels.reduce((sum, channel, i) =>
    sum + [0.2126, 0.7152, 0.0722][i]! * ((channel / 255 + 0.055) / 1.055) ** 2.4, 0);
  // Boost saturation-preserving brightness first, then mix in white as needed.
  const gain = Math.min(1.55, 255 / Math.max(...rgb));
  let light = rgb.map(v => v * gain);
  while (luminance(light) < 0.31) light = light.map(v => v + (255 - v) * 0.1);
  const hex = (channels: number[]) => "#" + channels.map(v => Math.round(v).toString(16).padStart(2, "0")).join("");
  // Keep the crowd saturated. Neutral kits use FootSimu lime for the call to action.
  const stand = hex(rgb.map((channel, i) => (channel + light[i]!) / 2));
  const accent = Math.max(...rgb) - Math.min(...rgb) > 25 ? hex(light) : "#c0fa4d";
  return { primary, accent, stand };
}
