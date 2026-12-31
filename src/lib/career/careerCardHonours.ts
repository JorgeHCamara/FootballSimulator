/** Layout of the trophies and individual awards line on the 1200x630 Career Card. */

export const CAREER_CARD_HONOURS = {
  left: 40,
  right: 1160,
  gap: 48,
  y: 590,
  size: 17,
  weight: 650,
} as const;

export type HonourItem = { count: number; label: string };
export type MeasureText = (text: string) => number;

const SEP = "  ·  ";

export function honourLine(items: HonourItem[], total: number, empty: string, shown = 2) {
  if (!total) return empty;
  const take = items.slice(0, Math.max(0, shown));
  const parts = take.map(item => `${item.count}x ${item.label}`);
  const rest = total - take.reduce((n, item) => n + item.count, 0);
  if (rest > 0) return parts.length ? `${parts.join(SEP)}${SEP}+${rest}` : `+${rest}`;
  return parts.join(SEP) || String(total);
}

function clip(text: string, max: number, measure: MeasureText) {
  if (max <= 0) return "";
  if (measure(text) <= max) return text;
  const ellipsis = "…";
  if (measure(ellipsis) > max) return "";
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${text.slice(0, mid).trimEnd()}${ellipsis}`;
    if (measure(candidate) <= max) lo = mid;
    else hi = mid - 1;
  }
  return lo ? `${text.slice(0, lo).trimEnd()}${ellipsis}` : ellipsis;
}

/** Longest honour line that fits in `max`, dropping named items for +N before clipping. */
export function fitHonourLine(
  prefix: string, items: HonourItem[], total: number, empty: string, max: number, measure: MeasureText,
) {
  const full = (body: string) => `${prefix}${SEP}${body}`;
  if (!total) return clip(full(empty), max, measure);
  const maxShown = Math.min(2, items.length);
  for (let shown = maxShown; shown >= 0; shown--) {
    const text = full(honourLine(items, total, empty, shown));
    if (measure(text) <= max) return text;
  }
  return clip(full(`+${total}`), max, measure);
}

function trophyFloor(prefix: string, items: HonourItem[], total: number, empty: string, measure: MeasureText) {
  const fallback = total ? `${prefix}${SEP}+${total}` : `${prefix}${SEP}${empty}`;
  return Math.min(measure(fallback), measure(`${prefix}${SEP}${honourLine(items, total, empty)}`));
}

export function layoutCareerCardHonours(input: {
  titlesLabel: string;
  trophies: HonourItem[];
  trophyTotal: number;
  noTrophies: string;
  awardsLabel: string;
  prizes: HonourItem[];
  awardTotal: number;
  measure: MeasureText;
}) {
  const { left, right, gap } = CAREER_CARD_HONOURS;
  const row = right - left;
  const trophyMin = trophyFloor(input.titlesLabel, input.trophies, input.trophyTotal, input.noTrophies, input.measure);
  const awardsMax = Math.max(0, row - gap - trophyMin);
  const awards = fitHonourLine(
    input.awardsLabel, input.prizes, input.awardTotal, "0", awardsMax, input.measure,
  );
  const awardsWidth = input.measure(awards);
  const trophyMax = Math.max(0, right - awardsWidth - gap - left);
  const trophies = fitHonourLine(
    input.titlesLabel, input.trophies, input.trophyTotal, input.noTrophies, trophyMax, input.measure,
  );
  const trophyWidth = input.measure(trophies);
  return {
    trophies,
    awards,
    trophyX: left,
    awardsX: right,
    trophyMax,
    awardsWidth,
    trophyWidth,
    gap: right - awardsWidth - (left + trophyWidth),
  };
}
