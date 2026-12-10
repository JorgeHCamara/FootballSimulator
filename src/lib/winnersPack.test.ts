import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { historySlugs, leagueWinners } from "./winnersData.ts";
import { packWinners, unpackWinners } from "./winnersPack.ts";

/* Every league's past winners, packed for the league page and unpacked by PastWinners: exactly what they were. */

describe("the league page's packed past winners", () => {
  it("come back exactly as they were, through JSON as the page sends them, for every league's history", () => {
    const slugs = historySlugs();
    assert.ok(slugs.length > 10);
    for (const slug of slugs) {
      const rows = leagueWinners(slug)!;
      assert.deepEqual(unpackWinners(JSON.parse(JSON.stringify(packWinners(rows)))), rows, slug);
    }
  });

  it("are far smaller, and unpacked rows pass through as they are", () => {
    const rows = leagueWinners("premier-league")!;
    assert.ok(JSON.stringify(packWinners(rows)).length * 3 < JSON.stringify(rows).length);
    assert.equal(unpackWinners(rows), rows);
  });
});
