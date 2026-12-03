import { INTER_ADVANCE } from "./interWidths.ts";

/*
 * The My World country card's layout (issue #214), worked out apart from the drawing: next/og has no text
 * measurement and no CSS grid, and a name must never be cut or overlap another when it could fit. Text widths come from
 * Inter's measured advances (interWidths.ts, the same bundled font the card draws with), with a margin; the lists show
 * as many clubs as fit, the rest as "+N", never a smaller font.
 *
 * The card is 1200×630 with 28/36/20 padding (the approved mockup): header, the player's club, the champions' panel,
 * the movement blocks and the footer, stacked, the movement blocks taking what's left.
 */

export const CARD_W = 1200;
export const CARD_H = 630;
export const PAD = { top: 28, side: 36, bottom: 20 };
const CONTENT_W = CARD_W - 2 * PAD.side;
const CONTENT_H = CARD_H - PAD.top - PAD.bottom;

/** Heights of the fixed parts (the mockup's). */
export const HEADER_H = 48;
export const BODY_GAP = 18;
export const PLAYER_H = 68;
export const FOOTER_H = 30;
const CHAMP_MARGIN = 14;
const CHAMP_PAD = { top: 10, bottom: 12, side: 16 };
const CHAMP_LABEL_H = 21;
export const CHAMP_ROW_H = 28;
export const CHAMP_ROW_GAP = 6;
const MOVES_MARGIN = 12;
export const COL_GAP = 12;
export const COL_PAD = { top: 12, bottom: 14, side: 14 };
export const CLUB_ROW_H = 24;
export const CLUB_ROW_GAP = 6;
export const GROUP_LABEL_H = 16;
const GROUP_GAP = 10;
/** An initials circle and the gap before the name. */
export const INITIALS = 22;
const INITIALS_GAP = 7;
const TITLE_LINE_H = 18;
const TITLE_GAP = 8;
/** The estimate's margin over the measured advances (kerning only ever narrows). */
const MARGIN = 1.03;

type Weight = 600 | 700 | 800;

/** A text's width in px: Inter's advances at `size`, plus the letter spacing (in em), with the margin. */
export function textWidth(text: string, weight: Weight, size: number, spacingEm = 0): number {
  const table = INTER_ADVANCE[weight];
  let total = 0;
  for (const c of text) total += ((table[c] ?? 800) / 1000 + spacingEm) * size;
  return total * MARGIN;
}

/** The text cut with an ellipsis to fit `max` px (unchanged when it fits). */
export function fitText(text: string, weight: Weight, size: number, spacingEm: number, max: number): string {
  if (textWidth(text, weight, size, spacingEm) <= max) return text;
  const chars = [...text];
  while (chars.length > 1 && textWidth(`${chars.join("").trimEnd()}…`, weight, size, spacingEm) > max) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

export interface ClubInfo {
  name: string;
  shortName: string;
  tla: string;
  /** The visitor's own club: always named in a list, and drawn stronger. */
  mine?: boolean;
}

/** A club of a list (the short name, as the in-app review lists it) or the "+N" that stands for the rest. */
export type ListItem = { kind: "club"; text: string; initials: string; mine: boolean } | { kind: "more"; text: string };

export interface PlanGroup {
  direction: "up" | "down";
  /** The group's label (cut and shrunk to its width) and its font size. */
  label: string;
  labelSize: number;
  /** The list laid out in `columns` columns, `rows` rows high. */
  items: ListItem[];
  columns: 1 | 2;
  rows: number;
  /** Clubs the list names by id that are not shown (they count in the "+N"). */
  hidden: number;
}

export interface PlanBlock {
  /** One or two lines (two when "A · B" doesn't fit the block's width at the smallest size) and their font size. */
  title: string[];
  titleSize: number;
  /** Up and down side by side, or one above the other. */
  mode: "split" | "stacked";
  groups: [PlanGroup, PlanGroup];
}

export interface ChampionItem {
  label: string;
  /** The club's name, its short name when the name doesn't fit its cell, cut only when not even that fits. */
  name: string;
}

export interface Plan {
  champions: { columns: 2 | 3; rows: number; height: number; items: ChampionItem[]; cellWidth: number };
  /** One block's width each: equal, unless a block can't name its clubs at that width and another has room to spare. */
  moves: { columns: number; widths: number[]; height: number; blockHeight: number; blocks: PlanBlock[] };
}

export interface MoveInput {
  /** "Série A · Série B", or the lowest tier's own name. */
  title: string;
  /** Used when the title doesn't fit one line: the two names, one a line. */
  titleLines: string[];
  upLabel: string;
  downLabel: string;
  up: ClubInfo[];
  upMore: number;
  down: ClubInfo[];
  downMore: number;
}

export interface PlanInput {
  champions: { label: string; name: string; shortName: string }[];
  moves: MoveInput[];
}

const rowsHeight = (rows: number, row: number, gap: number) => (rows > 0 ? rows * row + (rows - 1) * gap : 0);
/** How many rows of `row` px with `gap` between fit in `height` px. */
const rowsIn = (height: number, row: number, gap: number) => Math.max(0, Math.floor((height + gap) / (row + gap)));

const CLUB_FONT = { weight: 600 as Weight, size: 18, spacing: -0.02 };
/** A club's row: its circle, a gap and its name (the visitor's club in bold). */
export const clubWidth = (c: Pick<ClubInfo, "shortName" | "mine">) => INITIALS + INITIALS_GAP + textWidth(c.shortName, c.mine ? 800 : CLUB_FONT.weight, CLUB_FONT.size, CLUB_FONT.spacing);
const LABEL_SIZES = [11, 10, 9];
const labelWidth = (text: string, size = 11) => 13 + 4 + textWidth(text.toUpperCase(), 800, size, 0.06);
/** A group's label at the largest size that fits `max` px (the arrow and its gap included), cut at the smallest. */
function fitLabel(text: string, max: number): { text: string; size: number } {
  const upper = text.toUpperCase();
  const size = LABEL_SIZES.find((s) => labelWidth(text, s) <= max);
  if (size) return { text: upper, size };
  const smallest = LABEL_SIZES[LABEL_SIZES.length - 1]!;
  return { text: fitText(upper, 800, smallest, 0.06, max - 17), size: smallest };
}
const TITLE_SIZES = [15, 14, 13];

/** The champions' panel's height for `n` champions in `columns` columns. */
function championsHeight(rows: number) {
  return CHAMP_MARGIN + CHAMP_PAD.top + CHAMP_LABEL_H + rowsHeight(rows, CHAMP_ROW_H, CHAMP_ROW_GAP) + CHAMP_PAD.bottom;
}

/**
 * One group's items: every club while they fit in `capacity` places, else the first ones and "+N" for the rest.
 * The visitor's own club is always named: when it would fall into the "+N", it takes the place of the last club shown.
 */
function fitItems(clubs: ClubInfo[], more: number, capacity: number): ListItem[] {
  const item = (c: ClubInfo): ListItem => ({ kind: "club", text: c.shortName, initials: c.tla.slice(0, 3).toUpperCase(), mine: c.mine === true });
  const total = clubs.length + more;
  if (total === 0) return [];
  if (clubs.length + (more > 0 ? 1 : 0) <= capacity) return more > 0 ? [...clubs.map(item), { kind: "more", text: `+${more}` }] : clubs.map(item);
  const mine = clubs.find((c) => c.mine);
  // No room for a chip beside the visitor's club: it alone (the count of the rest is dropped).
  if (mine && capacity <= 1) return [item(mine)];
  // Not all fit: the chip takes the last place and stands for what's left.
  const slots = Math.max(0, capacity - 1);
  let shown = clubs.slice(0, slots);
  if (mine && !shown.includes(mine) && slots > 0) shown = [...shown.slice(0, slots - 1), mine];
  return [...shown.map(item), { kind: "more", text: `+${total - shown.length}` }];
}

/** How many of the clubs named by id aren't shown (they count in "+N"). */
const hiddenIn = (items: ListItem[], clubs: ClubInfo[]) => clubs.length - items.filter((it) => it.kind === "club").length;

/** The items a group needs `rows` rows for, in `columns` columns. */
const rowsFor = (count: number, columns: number) => Math.ceil(count / columns);

/** Lays one movement block out in a column `width` px wide and `height` px high. */
function planBlock(move: MoveInput, width: number, height: number): PlanBlock {
  const innerW = width - 2 * COL_PAD.side;
  const titleSize = TITLE_SIZES.find((size) => textWidth(move.title, 800, size, -0.01) <= innerW);
  const titleLines = titleSize ? [move.title] : move.titleLines;
  const titleH = titleLines.length * TITLE_LINE_H + TITLE_GAP;
  const innerH = height - COL_PAD.top - COL_PAD.bottom - titleH;
  const widest = Math.max(0, ...[...move.up, ...move.down].map(clubWidth));
  const subW = (innerW - 12) / 2;
  const split = widest <= subW && labelWidth(move.upLabel) <= subW && labelWidth(move.downLabel) <= subW;
  const heading = (group: "up" | "down", max: number) => {
    const label = fitLabel(group === "up" ? move.upLabel : move.downLabel, max);
    return { direction: group, label: label.text, labelSize: label.size };
  };
  const base = { title: titleLines, titleSize: titleSize ?? TITLE_SIZES[TITLE_SIZES.length - 1]! };
  if (split) {
    const capacity = rowsIn(innerH - GROUP_LABEL_H - 5, CLUB_ROW_H, CLUB_ROW_GAP);
    const make = (g: "up" | "down", clubs: ClubInfo[], more: number): PlanGroup => {
      const items = fitItems(clubs, more, capacity);
      return { ...heading(g, subW), items, columns: 1, rows: items.length, hidden: hiddenIn(items, clubs) };
    };
    return { ...base, mode: "split", groups: [make("up", move.up, move.upMore), make("down", move.down, move.downMore)] };
  }
  // Stacked: one above the other, each in two columns when its names fit two, with the rows left shared out.
  const columns = (clubs: ClubInfo[]): 1 | 2 => (clubs.length > 1 && Math.max(0, ...clubs.map(clubWidth)) <= (innerW - 10) / 2 ? 2 : 1);
  const cols = { up: columns(move.up), down: columns(move.down) };
  const totalRows = rowsIn(innerH - 2 * (GROUP_LABEL_H + 5) - GROUP_GAP, CLUB_ROW_H, CLUB_ROW_GAP);
  // Rows each group wants (the "+N" chip is an item too); the bigger shrinks first until both fit.
  const want = {
    up: rowsFor(move.up.length + (move.upMore > 0 ? 1 : 0), cols.up),
    down: rowsFor(move.down.length + (move.downMore > 0 ? 1 : 0), cols.down),
  };
  const rows = { ...want };
  while (rows.up + rows.down > totalRows) {
    if (rows.up >= rows.down && rows.up > 1) rows.up--;
    else if (rows.down > 1) rows.down--;
    else break;
  }
  const make = (g: "up" | "down", clubs: ClubInfo[], more: number): PlanGroup => {
    const items = fitItems(clubs, more, rows[g] * cols[g]);
    return { ...heading(g, innerW), items, columns: cols[g], rows: rowsFor(items.length, cols[g]), hidden: hiddenIn(items, clubs) };
  };
  return { ...base, mode: "stacked", groups: [make("up", move.up, move.upMore), make("down", move.down, move.downMore)] };
}

/** The champions' cells: how many columns (3 when there are more than four and every club still fits whole), and each club's text. */
function planChampions(input: PlanInput["champions"]): Plan["champions"] {
  const count = input.length;
  const cell = (columns: number) => (CONTENT_W - 2 * CHAMP_PAD.side - (columns - 1) * 28) / columns;
  const items = (columns: number) =>
    input.map((c): ChampionItem & { whole: boolean } => {
      // The trophy, the competition's name and the club's, in the cell.
      const room = cell(columns) - 18 - 8 - textWidth(c.label, 600, 15) - 8 - 6;
      const fits = (text: string) => textWidth(text, 800, 20, -0.02) <= room;
      const name = fits(c.name) ? c.name : fits(c.shortName) ? c.shortName : fitText(c.shortName, 800, 20, -0.02, room);
      return { label: c.label, name, whole: fits(c.name) || fits(c.shortName) };
    });
  const candidates: (2 | 3)[] = count > 4 ? [3, 2] : [2];
  const columns = candidates.find((n) => items(n).every((i) => i.whole)) ?? candidates[candidates.length - 1]!;
  const rows = Math.max(1, Math.ceil(count / columns));
  return { columns, rows, height: championsHeight(rows), cellWidth: cell(columns), items: items(columns).map(({ label, name }) => ({ label, name })) };
}

/** Narrowest a block's column is drawn at, and widest (a share of the row) it is given to name its clubs. */
const BLOCK_STEP = 4;
const BLOCK_MAX_SHARE = 0.55;

/** The narrowest width at which a block names every club it lists by id (`cap`, when none does). */
function blockNeed(move: MoveInput, height: number, cap: number): number {
  const lowest = Math.ceil(Math.max(0, ...[...move.up, ...move.down].map(clubWidth)) + 2 * COL_PAD.side);
  for (let width = lowest; width < cap; width += BLOCK_STEP) {
    const block = planBlock(move, width, height);
    if (block.groups[0].hidden === 0 && block.groups[1].hidden === 0) return width;
  }
  return cap;
}

/**
 * The blocks' widths. Equal columns, as long as each block names every club it lists; when one can't, the blocks that
 * need less than an equal share give the rest to those that need more (England's League One · League Two, 4 up and 4
 * down, beside the half-empty National League's).
 */
function blockWidths(moves: MoveInput[], height: number): number[] {
  const n = moves.length;
  const total = CONTENT_W - (n - 1) * COL_GAP;
  const equal = total / n;
  const full = (m: MoveInput) => {
    const block = planBlock(m, equal, height);
    return block.groups[0].hidden === 0 && block.groups[1].hidden === 0;
  };
  if (n < 2 || moves.every(full)) return moves.map(() => equal);
  const cap = Math.round(total * BLOCK_MAX_SHARE);
  const need = moves.map((m) => Math.min(blockNeed(m, height, cap), cap));
  const donors = need.map((w, i) => (w < equal ? i : -1)).filter((i) => i >= 0);
  const receivers = need.map((w, i) => (w > equal ? i : -1)).filter((i) => i >= 0);
  if (donors.length === 0 || receivers.length === 0) return moves.map(() => equal);
  const free = donors.reduce((sum, i) => sum + (equal - need[i]!), 0);
  const deficit = receivers.reduce((sum, i) => sum + (need[i]! - equal), 0);
  const widths = moves.map(() => equal);
  if (deficit <= free) {
    for (const i of receivers) widths[i] = need[i]!;
    for (const i of donors) widths[i] = need[i]!;
    // What's left goes back to the donors, evenly.
    const left = total - widths.reduce((sum, w) => sum + w, 0);
    for (const i of donors) widths[i]! += left / donors.length;
  } else {
    for (const i of donors) widths[i] = need[i]!;
    for (const i of receivers) widths[i] = equal + (free * (need[i]! - equal)) / deficit;
  }
  return widths;
}

/** The whole card's layout from its texts. */
export function planCard(input: PlanInput): Plan {
  const champions = planChampions(input.champions);
  const movesHeight = CONTENT_H - HEADER_H - BODY_GAP - PLAYER_H - champions.height - FOOTER_H - MOVES_MARGIN;
  const columns = Math.max(1, input.moves.length);
  const widths = input.moves.length ? blockWidths(input.moves, movesHeight) : [];
  const blocks = input.moves.map((m, i) => planBlock(m, widths[i]!, movesHeight));
  return { champions, moves: { columns, widths, height: movesHeight, blockHeight: movesHeight, blocks } };
}

export const layoutConstants = { CONTENT_W, CONTENT_H, MOVES_MARGIN, CHAMP_MARGIN, CHAMP_PAD, GROUP_GAP, INITIALS_GAP, TITLE_LINE_H, TITLE_GAP, CLUB_FONT, CHAMP_LABEL_H };
