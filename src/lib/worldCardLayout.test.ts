import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WORLD_CLUBS } from "../data/worldClubs.ts";
import { INTER_ADVANCE } from "./interWidths.ts";
import {
  CLUB_ROW_GAP,
  CLUB_ROW_H,
  COL_GAP,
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
const club = (name: string, shortName = name, tla = name.slice(0, 3).toUpperCase(), mine = false): ClubInfo => ({ name, shortName, tla, ...(mine ? { mine } : {}) });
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
      // (the visitor's own club, when it would be hidden, takes the last place shown)
      const mine = source.find((c) => c.mine);
      const expected = source.slice(0, named.length).map((c) => c.shortName);
      if (mine && !expected.includes(mine.shortName)) expected[expected.length - 1] = mine.shortName;
      assert.deepEqual(named.map((it) => it.text), expected, `block ${i} ${side}`);
      const hidden = more.length ? Number(more[0]!.text.slice(1)) : 0;
      assert.equal(named.length + hidden, total(m)[side], `block ${i} ${side}: shown + hidden`);
      // Each name fits its cell (an initials circle, a gap and the name at 18px).
      const inner = plan.moves.widths[i]! - 2 * COL_PAD.side;
      const cell = g.columns === 2 ? (inner - 10) / 2 : g.items.length ? (block.mode === "split" ? (inner - 12) / 2 : inner) : 0;
      for (const it of named) assert.ok(INITIALS + layoutConstants.INITIALS_GAP + textWidth(it.text, it.kind === "club" && it.mine ? 800 : 600, 18, -0.02) <= cell, `${it.text} in ${cell}px`);
    }
  });
}

/** Real English clubs' short names, as the list has them (src/data/worldClubs.ts), longest first: the worst a block can hold. */
const ENGLISH = Object.values(WORLD_CLUBS.ENG!).map(([name, shortName, tla]) => club(name, shortName, tla)).sort((a, b) => b.shortName.length - a.shortName.length);
const typical = (n: number, from: number) => ENGLISH.filter((c) => c.shortName.length <= 12).slice(from, from + n);

describe("the country card's layout (#214)", () => {
  it("England: four blocks in one row, the four tiers' champions and both cups in the panel", () => {
    const input = england(3);
    const plan = planCard(input);
    assert.equal(plan.moves.blocks.length, 4);
    assert.equal(plan.moves.columns, 4);
    assert.ok(Math.abs(plan.moves.widths.reduce((a, b) => a + b, 0) + 3 * COL_GAP - layoutConstants.CONTENT_W) < 1, "the blocks fill the row");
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

  it("England in a normal season names every mover: 3 and 3, 3 and 3, 4 and 4, 2 and 2, whole and at 18px, in blocks sized by what they hold", () => {
    // Real short names, up to twelve letters (the longest the review's lists show whole in a block).
    for (const from of [0, 5, 11, 17, 23]) {
      const input: PlanInput = {
        champions: champions(6),
        moves: [
          move("Premier League · Championship", typical(3, from), typical(3, from + 3)),
          move("Championship · League One", typical(3, from + 6), typical(3, from + 9)),
          move("League One · League Two", typical(4, from + 12), typical(4, from + 16)),
          move("League Two", typical(2, from + 20), typical(2, from + 22), 0, 0, true),
        ],
      };
      const plan = planCard(input);
      check(plan, input);
      for (const block of plan.moves.blocks) for (const g of block.groups) assert.equal(g.hidden, 0, `${block.title} (from ${from})`);
      for (const block of plan.moves.blocks) for (const g of block.groups) assert.ok(g.items.every((it) => it.kind === "club"), "no +N");
    }
  });

  it("England with the site's longest short names (Fleetwood Town, Boreham Wood, Middlesbrough…) still names all 4 and 4: the block takes the room the National League's leaves", () => {
    const widest = (c: ClubInfo) => textWidth(c.shortName, 600, 18, -0.02);
    const longest = [...ENGLISH].sort((a, b) => widest(b) - widest(a));
    const pick = (n: number, from: number) => longest.slice(from, from + n);
    const input: PlanInput = {
      champions: champions(6),
      moves: [
        move("Premier League · Championship", pick(3, 0), pick(3, 3)),
        move("Championship · League One", pick(3, 6), pick(3, 9)),
        move("League One · League Two", pick(4, 12), pick(4, 16)),
        move("League Two", pick(2, 20), pick(2, 22), 0, 0, true),
      ],
    };
    const plan = planCard(input);
    check(plan, input);
    for (const block of plan.moves.blocks) for (const g of block.groups) assert.equal(g.hidden, 0, block.title.join(" "));
    assert.equal(Math.max(...plan.moves.widths), plan.moves.widths[2], "the 4 and 4 block is the widest");
  });

  it("the visitor's own club is always named: 4th in League One · League Two's up list, it takes a place the others lose (they count in +N)", () => {
    const six = clubs(6);
    const me = club("Fairhaven Athletic", "Fairhaven", "FAI", true);
    const input: PlanInput = {
      champions: champions(6),
      moves: [
        move("Premier League · Championship", clubs(3), clubs(3, 3)),
        move("Championship · League One", clubs(3, 1), clubs(3, 4)),
        move("League One · League Two", [...six.slice(0, 3), me], clubs(4, 5)),
        move("League Two", clubs(2, 3), clubs(2, 6), 0, 0, true),
      ],
    };
    const plan = planCard(input);
    check(plan, input);
    const up = plan.moves.blocks[2]!.groups[0];
    assert.ok(up.items.some((it) => it.kind === "club" && it.text === "Fairhaven" && it.mine), "named, and marked");
    // Too long for any block to hold: the visitor's club still takes a place, the rest count in "+N".
    const long: PlanInput = { ...input, moves: input.moves.map((m, i) => (i === 2 ? { ...m, up: [...clubs(11), me], upMore: 4 } : m)) };
    const crowded = planCard(long);
    check(crowded, long);
    const names = crowded.moves.blocks[2]!.groups[0].items;
    assert.ok(names.some((it) => it.kind === "club" && it.mine), "named in a crowded list");
    assert.equal(names.filter((it) => it.kind === "more").length, 1);
    assert.equal(names.filter((it) => it.kind === "club").length + Number((names.at(-1) as { text: string }).text.slice(1)), 16, "shown + counted = all 16");
    // Down lists too, and a one-place list: the visitor's club alone.
    const down: PlanInput = { ...input, moves: input.moves.map((m, i) => (i === 1 ? { ...m, down: [...clubs(8), me] } : m)) };
    assert.ok(planCard(down).moves.blocks[1]!.groups[1].items.some((it) => it.kind === "club" && it.mine));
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
