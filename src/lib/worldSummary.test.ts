import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { createWorld, CUP_POOL_ID_BASE, NATIONAL_LEAGUE_ID_BASE, playSeason, seasonMoves, startNextSeason, type StartPack, type World } from "./myWorld.ts";
import { worldStartPack } from "./myWorldStart.ts";
import { decodeWorldResult, encodeWorldResult, SAMPLE_ID_STEP } from "./worldCard.ts";
import { resolveWorldResult } from "./worldCardClub.ts";
import { isListed, summarizeSeason } from "./worldSummary.ts";

/*
 * A finished season as the card's link (issue #214): from the sample world (no network, FOOTSIMU_SAMPLE_DATA=1), the
 * link holds ids only, every club the card names resolves from the list, and a club the list can't name (the cups'
 * outside sides, new clubs) is a "+N", never an id of its own.
 */
let pack: StartPack;
let world: World;
let after: World;
before(async () => {
  process.env.FOOTSIMU_SAMPLE_DATA = "1";
  pack = await worldStartPack();
  world = createWorld(pack, { league: "EL2", club: pack.leagues[3]!.teams[4]!.id }, 42, new Date("2026-11-06T12:00:00Z"));
  after = playSeason(world);
});

describe("the season as the country card's link (#214)", () => {
  it("England: the club's place, the four champions, both cups and the four blocks, by id", async () => {
    const record = after.history[0]!;
    const summary = summarizeSeason(after, record)!;
    assert.ok(summary);
    assert.equal(summary.country, "ENG");
    assert.equal(summary.code, "EL2");
    assert.equal(summary.year, record.year);
    assert.deepEqual(summary.champions.map((c) => c.code), ["PL", "ELC", "EL1", "EL2"]);
    assert.deepEqual(summary.cups.map((c) => c.code), ["FAC", "EFC"]);
    assert.deepEqual(summary.moves.map((m) => m.upper), ["PL", "ELC", "EL1", "EL2"]);
    // As the review's own moves: every club is named by id or counted.
    const moves = seasonMoves(after, record);
    summary.moves.forEach((m, i) => {
      assert.equal(m.up.length + m.upMore, moves[i]!.up.length, m.upper);
      assert.equal(m.down.length + m.downMore, moves[i]!.down.length, m.upper);
    });
    // The National League's two clubs coming up are on the list (it names them); the cups' outside sides are not.
    assert.ok(summary.moves[3]!.up.length + summary.moves[3]!.upMore === 2);
    // The link round-trips, and every club in it resolves from the list (the same card the page draws).
    const code = encodeWorldResult(summary);
    assert.deepEqual(decodeWorldResult(code), summary);
    const resolved = await resolveWorldResult(code);
    assert.ok(resolved, "every id is a club the list names");
    assert.equal(resolved.club.name, after.clubs[after.userClub]!.name);
    // The champions are the tables' first places.
    record.divisions.forEach((d, i) => {
      const winner = after.clubs[d.rows[0]![0]]!;
      assert.equal(resolved.championClubs[i]?.name ?? "", isListed(winner) ? winner.name : "", d.code);
    });
  });

  it("a club the list can't name (a cup side, a new club) is counted, never sent as an id", () => {
    const record = after.history[0]!;
    const pool = after.cupPool[0]!;
    assert.ok(pool > CUP_POOL_ID_BASE && pool < NATIONAL_LEAGUE_ID_BASE);
    assert.equal(isListed(after.clubs[pool]), false);
    assert.equal(isListed({ ...after.clubs[after.userClub]!, origin: "new" }), false);
    assert.equal(isListed({ ...after.clubs[after.userClub]!, realId: undefined }), false);
    assert.equal(isListed(after.clubs[after.userClub]), true);
    // A promoted cup side: one more in the block, and the club's id isn't in the link.
    const moves = seasonMoves(after, record);
    const edited = { ...record, divisions: record.divisions.map((d) => ({ ...d, rows: d.rows.map((r) => r.slice() as typeof r) })) };
    const last = edited.divisions.find((d) => d.code === "EL2")!;
    const target = last.rows.find((r) => r[0] !== after.userClub && r[8] !== "C" && r[8] !== "P" && r[8] !== "W" && r[8] !== "R")!;
    const idx = last.rows.indexOf(target);
    // A cup side now sitting in the division, relegated (its id is the pool's, as a promoted side keeps it).
    last.rows[idx] = [pool, ...target.slice(1, 8), "R"] as typeof target;
    const summary = summarizeSeason(after, edited)!;
    const el2 = summary.moves.find((m) => m.upper === "EL2")!;
    assert.equal(el2.down.length + el2.downMore, moves.find((m) => m.upper === "EL2")!.down.length + 1);
    assert.ok(el2.downMore >= 1);
    assert.ok(!JSON.stringify(summary).includes(String(after.clubs[pool]!.realId)), "the cup side's id is not in the link");
  });

  it("a visitor's club the list can't name has no card (no link), and a record from before the cups has none either", () => {
    const record = after.history[0]!;
    const cupSide = { ...after, clubs: { ...after.clubs, [after.userClub]: { ...after.clubs[after.userClub]!, realId: undefined } } };
    assert.equal(summarizeSeason(cupSide, record), undefined);
    assert.equal(summarizeSeason(after, { ...record, cups: undefined }), undefined);
  });

  it("sample data, three seasons: clubs numbered within each league never get confused or repeated (the card names the club the app shows)", async () => {
    // A club that moves division keeps its sample number, which another club of the new division has too.
    let w = createWorld(pack, { league: "EL2", club: pack.leagues[3]!.teams[4]!.id }, 7, new Date("2026-11-06T12:00:00Z"));
    const seen = new Set<string>();
    for (let season = 0; season < 3; season++) {
      const done = playSeason(w);
      const record = done.history.at(-1)!;
      const summary = summarizeSeason(done, record)!;
      assert.ok(summary, `season ${season + 1}`);
      const code = encodeWorldResult(summary);
      assert.deepEqual(decodeWorldResult(code), summary, "a summary never holds an id twice");
      const resolved = (await resolveWorldResult(code))!;
      assert.ok(resolved, `season ${season + 1}: every id resolves`);
      assert.equal(resolved.club.name, done.clubs[done.userClub]!.name, `season ${season + 1}: the visitor's club`);
      assert.equal(resolved.club.shortName, done.clubs[done.userClub]!.shortName);
      // Every club named is the one the app shows.
      const moves = seasonMoves(done, record);
      const listed = (ids: number[]) => ids.filter((id) => isListed(done.clubs[id])).map((id) => done.clubs[id]!.name);
      moves.forEach((m, i) => {
        assert.deepEqual(resolved.upClubs[i]!.map((c) => c.name), listed(m.up).slice(0, resolved.upClubs[i]!.length), `${m.upper} up`);
        assert.deepEqual(resolved.downClubs[i]!.map((c) => c.name), listed(m.down).slice(0, resolved.downClubs[i]!.length), `${m.upper} down`);
        // The visitor's club is marked wherever it moves.
        const moved = [...m.up, ...m.down].includes(done.userClub);
        assert.equal([...resolved.upClubs[i]!, ...resolved.downClubs[i]!].some((c) => c.mine), moved, `${m.upper}: the visitor's club marked when it moves`);
      });
      record.divisions.forEach((d, i) => {
        const winner = done.clubs[d.rows[0]![0]]!;
        assert.equal(resolved.championClubs[i]?.name, isListed(winner) ? winner.name : undefined, `${d.code} champion`);
      });
      seen.add(code);
      w = startNextSeason(done);
    }
    assert.equal(seen.size, 3, "a card per season");
  });

  it("two clubs of one country sharing a number get different ids: the nth in the world's order is `number + n × SAMPLE_ID_STEP`", () => {
    const record = after.history[0]!;
    const numbers = new Map<number, number[]>();
    for (const club of Object.values(after.clubs)) if (isListed(club) && club.country === "ENG") numbers.set(club.realId, [...(numbers.get(club.realId) ?? []), club.id]);
    const [number, ids] = [...numbers].find(([, list]) => list.length > 1 && list.every((id) => record.divisions.some((d) => d.rows.some((r) => r[0] === id))))!;
    assert.ok(ids.length > 1, "the sample leagues number their clubs from 1 each");
    const sorted = [...ids].sort((a, b) => a - b);
    sorted.forEach((id, n) => assert.equal(summarizeSeason({ ...after, userClub: id }, record)!.clubId, number + n * SAMPLE_ID_STEP));
  });
});
