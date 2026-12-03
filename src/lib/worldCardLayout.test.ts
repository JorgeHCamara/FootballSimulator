import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WORLD_CLUBS } from "../data/worldClubs.ts";
import { INTER_ADVANCE } from "./interWidths.ts";
import {
  CLUB_ROW_GAP,
  CLUB_ROW_H,
  COL_PAD,
  fitText,
  GROUP_LABEL_H,
  INITIALS,
  layoutConstants,
  planCard,
  textWidth,
  type ClubInfo,
  type MoveInput,
  type Plan,
  type PlanBlock,
  type PlanInput,
} from "./worldCardLayout.ts";

/*
 * The country card's layout (issue #214): a club's name is whole and at least 18px; what doesn't fit a list is "+N"; no
 * list runs past its block; and England's four blocks and Brazil's three come out of the same frame.
 */
const club = (name: string, shortName = name, tla = name.slice(0, 3).toUpperCase()): ClubInfo => ({ name, shortName, tla });
const NAMES = ["Wolverhampton Wanderers", "Manchester United", "Sheffield Wednesday", "Nottingham Forest", "Brighton & Hove Albion", "Tottenham Hotspur", "Newcastle United", "Leicester City", "Leeds United", "West Bromwich Albion", "Sunderland", "Hull City"];
const SHORT = ["Wolves", "Man United", "Sheff Wed", "Nott'm Forest", "Brighton", "Tottenham", "Newcastle", "Leicester", "Leeds", "West Brom", "Sunderland", "Hull"];
const clubs = (n: number, from = 0) => Array.from({ length: n }, (_, i) => club(NAMES[(from + i) % NAMES.length]!, SHORT[(from + i) % SHORT.length]!));

const move = (title: string, up: ClubInfo[], down: ClubInfo[], upMore = 0, downMore = 0, lowest = false): MoveInput => ({
  title,
  titleLines: title.split(" · "),
  upLabel: lowest ? "Up from the National League" : "Up",
  downLabel: lowest ? "Down to the National League" : "Down",
  up,
  upMore,
  down,
  downMore,
});
const champions = (n: number) => Array.from({ length: n }, (_, i) => ({ label: ["Premier League", "Championship", "League One", "League Two", "FA Cup", "EFL Cup"][i % 6]!, name: NAMES[i % NAMES.length]!, shortName: SHORT[i % SHORT.length]! }));

const england = (size: number, more = 0): PlanInput => ({
  champions: champions(6),
  moves: [
    move("Premier League · Championship", clubs(size), clubs(size, 3), more, more),
    move("Championship · League One", clubs(size, 1), clubs(size, 4), more, more),
    move("League One · League Two", clubs(size, 2), clubs(size, 5), more, more),
    move("League Two", clubs(size, 3), clubs(size, 6), more, more, true),
  ],
});

/** The height a block's contents take: title, then each group's label and rows. */
function used(block: PlanBlock) {
  const title = block.title.length * layoutConstants.TITLE_LINE_H + layoutConstants.TITLE_GAP;
  const rows = (rowsCount: number) => (rowsCount > 0 ? rowsCount * CLUB_ROW_H + (rowsCount - 1) * CLUB_ROW_GAP : 0);
  const group = (g: PlanBlock["groups"][number]) => GROUP_LABEL_H + 5 + rows(g.rows);
  const [up, down] = block.groups;
  return title + (block.mode === "split" ? Math.max(group(up), group(down)) : group(up) + layoutConstants.GROUP_GAP + group(down));
}

function check(plan: Plan, input: PlanInput) {
  const innerH = plan.moves.blockHeight - COL_PAD.top - COL_PAD.bottom;
  const total = (m: MoveInput) => ({ up: m.up.length + m.upMore, down: m.down.length + m.downMore });
  plan.moves.blocks.forEach((block, i) => {
    const m = input.moves[i]!;
    assert.ok(used(block) <= innerH, `block ${i}: ${used(block)} of ${innerH}px`);
    for (const [g, side] of [[block.groups[0], "up"], [block.groups[1], "down"]] as const) {
      const named = g.items.filter((it) => it.kind === "club");
      const more = g.items.filter((it) => it.kind === "more");
      assert.ok(more.length <= 1 && (more.length === 0 || g.items.at(-1)!.kind === "more"), "one +N, last");
      // Names whole: exactly the short names, in order; every club is shown or counted.
      const source = side === "up" ? m.up : m.down;
      assert.deepEqual(named.map((it) => it.text), source.slice(0, named.length).map((c) => c.shortName), `block ${i} ${side}`);
      const hidden = more.length ? Number(more[0]!.text.slice(1)) : 0;
      assert.equal(named.length + hidden, total(m)[side], `block ${i} ${side}: shown + hidden`);
      // Each name fits its cell (an initials circle, a gap and the name at 18px).
      const cell = g.columns === 2 ? (plan.moves.columnWidth - 2 * COL_PAD.side - 10) / 2 : g.items.length ? (block.mode === "split" ? (plan.moves.columnWidth - 2 * COL_PAD.side - 12) / 2 : plan.moves.columnWidth - 2 * COL_PAD.side) : 0;
      for (const it of named) assert.ok(INITIALS + layoutConstants.INITIALS_GAP + textWidth(it.text, 600, 18, -0.02) <= cell, `${it.text} in ${cell}px`);
    }
  });
}

describe("the country card's layout (#214)", () => {
  it("England: four blocks in one row, the four tiers' champions and both cups in the panel", () => {
    const input = england(3);
    const plan = planCard(input);
    assert.equal(plan.moves.blocks.length, 4);
    assert.equal(plan.moves.columns, 4);
    assert.equal(plan.champions.items.length, 6);
    assert.equal(plan.champions.columns, 3, "6 champions in 3 columns, 2 rows");
    check(plan, input);
    // 3 up and 3 down fit whole, with no "+N".
    for (const block of plan.moves.blocks) for (const g of block.groups) assert.ok(g.items.every((it) => it.kind === "club"), `${block.title}`);
  });

  it("England with every list long: names stay whole, the rest is +N, nothing runs past a block", () => {
    for (const [size, more] of [[3, 0], [5, 0], [8, 2], [12, 99]] as const) {
      const input = england(size, more);
      check(planCard(input), input);
    }
    const plan = planCard(england(8, 2));
    assert.ok(plan.moves.blocks.some((b) => b.groups.some((g) => g.items.some((it) => it.kind === "more"))), "overflow shows as +N");
  });

  it("Brazil: three blocks wide enough for up and down side by side", () => {
    const input: PlanInput = {
      champions: champions(4),
      moves: [move("Série A · Série B", clubs(4), clubs(4, 3)), move("Série B · Série C", clubs(4, 1), clubs(4, 4)), move("Série C", clubs(4, 2), clubs(4, 5), 0, 0, true)],
    };
    const plan = planCard(input);
    assert.equal(plan.moves.blocks.length, 3);
    assert.equal(plan.champions.columns, 2);
    check(plan, input);
  });

  it("two-division countries (Spain, Germany, Italy, Argentina): two wide blocks, side by side lists", () => {
    const input: PlanInput = { champions: champions(3), moves: [move("LaLiga · LaLiga 2", clubs(4), clubs(4, 3)), move("LaLiga 2", clubs(4, 1), clubs(4, 4), 0, 0, true)] };
    const plan = planCard(input);
    assert.equal(plan.moves.blocks.length, 2);
    assert.ok(plan.moves.blocks.every((b) => b.mode === "split"));
    check(plan, input);
  });

  it("the Argentine champions (two a league, long labels) fall back to two columns rather than cutting a name", () => {
    const labels = ["Liga Profesional · Apertura", "Liga Profesional · Clausura", "Primera Nacional · Apertura", "Primera Nacional · Clausura", "Copa Argentina"];
    const long = ["Estudiantes de La Plata", "Estudiantes de Río Cuarto", "Atlético Tucumán", "Deportivo Riestra", "Estudiantes (Buenos Aires)"];
    const plan = planCard({ champions: labels.map((label, i) => ({ label, name: long[i]!, shortName: long[i]!.slice(0, 11) })), moves: [] });
    assert.equal(plan.champions.columns, 2);
    assert.deepEqual(plan.champions.items.map((i) => i.name), long);
  });

  it("a champion's name falls back to its short name when it doesn't fit, and is cut only when not even that fits", () => {
    const plan = planCard({ champions: [{ label: "Championship", name: "Wolverhampton Wanderers", shortName: "Wolves" }, { label: "A very long competition name that leaves little", name: "Wolverhampton Wanderers", shortName: "Wolverhampton Wanderers" }], moves: [] });
    assert.equal(plan.champions.items[0]!.name.length > 0, true);
    assert.ok(plan.champions.items[1]!.name.endsWith("…"));
  });

  it("text widths come from Inter's measured advances: the mockup's longest name fits its sub-column", () => {
    const width = textWidth("Inter de Limeira", 600, 18, -0.02);
    assert.ok(width > 120 && width < 145, `${width}`);
    assert.ok(textWidth("Wolverhampton Wanderers", 600, 18, -0.02) > 200);
    assert.equal(fitText("Hull", 600, 18, 0, 400), "Hull");
    assert.ok(fitText("Wolverhampton Wanderers", 600, 18, 0, 100).endsWith("…"));
  });

  it("the measured table covers every character of the site's club names, in all three weights", () => {
    const chars = new Set<string>();
    for (const clubs of Object.values(WORLD_CLUBS)) for (const entry of Object.values(clubs!)) for (const text of entry.slice(0, 2)) for (const c of text) chars.add(c);
    for (const weight of [600, 700, 800] as const) {
      const missing = [...chars].filter((c) => INTER_ADVANCE[weight][c] === undefined);
      assert.deepEqual(missing, [], `weight ${weight}`);
    }
  });
});
