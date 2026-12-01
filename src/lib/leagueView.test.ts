import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LEAGUE_VIEWS, parseView, viewHash } from "./leagueView.ts";

const all = { projected: true, rounds: true, wide: false };

describe("league simulator views", () => {
  it("the table without a hash, each view by its own", () => {
    assert.equal(parseView("", all), "table");
    assert.equal(parseView("#chances", all), "chances");
    assert.equal(parseView("#projected", all), "projected");
    assert.equal(parseView("#rounds", all), "rounds");
  });

  it("the projected views only where the page has them", () => {
    const none = { projected: false, rounds: false, wide: false };
    assert.equal(parseView("#projected", none), "table");
    assert.equal(parseView("#rounds", none), "table");
    assert.equal(parseView("#rounds", { projected: true, rounds: false, wide: false }), "table");
    assert.equal(parseView("#projected", { projected: true, rounds: false, wide: false }), "projected");
  });

  it("Matches on phones only: the table on a desktop (the fixtures are beside it)", () => {
    assert.equal(parseView("#matches", all), "matches");
    assert.equal(parseView("#matches", { ...all, wide: true }), "table");
    assert.equal(parseView("#chances", { ...all, wide: true }), "chances");
  });

  it("an unknown hash is the table", () => {
    assert.equal(parseView("#foo", all), "table");
    assert.equal(parseView("#", all), "table");
    assert.equal(parseView("#table", all), "table");
  });

  it("every view's hash leads back to it; the table's is none", () => {
    assert.equal(viewHash("table"), "");
    for (const view of LEAGUE_VIEWS) assert.equal(parseView(viewHash(view), all), view);
  });
});
