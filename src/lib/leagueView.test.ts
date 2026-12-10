import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chanceAnchor } from "./chancePages.ts";
import { chanceAnchorOf, LEAGUE_VIEWS, parseView, viewHash } from "./leagueView.ts";

const all = { projected: true, rounds: true, wide: false, winners: true, info: true };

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

  it("Past Winners and Info & FAQ (issue #257) only where the page has them", () => {
    assert.equal(parseView("#winners", all), "winners");
    assert.equal(parseView("#info", all), "info");
    assert.equal(parseView("#info", { ...all, wide: true }), "info");
    const none = { projected: true, rounds: true, wide: false };
    assert.equal(parseView("#winners", none), "table");
    assert.equal(parseView("#info", none), "table");
    assert.equal(parseView("#winners", { ...all, winners: false }), "table");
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

  it("a race's anchor (#chances-title, where an old chance page's address is sent) opens the Chances view", () => {
    for (const outcome of ["title", "promotion", "playoffs", "relegation"] as const) {
      assert.equal(parseView(`#${chanceAnchor(outcome)}`, all), "chances");
      assert.equal(parseView(`#${chanceAnchor(outcome)}`, { projected: false, rounds: false, wide: true }), "chances");
      assert.equal(chanceAnchorOf(`#${chanceAnchor(outcome)}`), `chances-${outcome}`);
    }
    assert.equal(chanceAnchorOf("#chances"), undefined);
    assert.equal(chanceAnchorOf("#chances-"), undefined);
    assert.equal(parseView("#chances-", all), "table");
  });
});
