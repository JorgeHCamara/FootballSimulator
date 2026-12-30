import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lightType, matchColours } from "./matchColours.ts";

const united = { primary: "#D71920", secondary: "#121212" };
const city = { primary: "#74BCE8", secondary: "#FFFFFF" };

describe("match programme colours", () => {
  it("keeps distinct shirts and uses contrasting type on each", () => {
    const colours = matchColours(united, city);
    assert.deepEqual(colours, [united.primary, city.primary]);
    assert.deepEqual(colours.map(lightType), [true, false]);
  });

  it("uses Sunderland's white change colour against United's red", () => {
    const [home, away] = matchColours(united, { primary: united.primary, secondary: "#FFFFFF" });
    assert.equal(home, united.primary);
    assert.equal(lightType(away), false);
  });

  it("can use a third colour when both of the away club's reds clash", () => {
    const [, away] = matchColours(united, { primary: "#EF0107", secondary: "#DC052D", tertiary: "#063672" });
    assert.equal(away, "#063672");
  });

  it("separates teams even with an unknown badge or a single colour", () => {
    const white = { primary: "#FFFFFF", secondary: "#FFFFFF" };
    for (const colours of [matchColours(undefined, undefined), matchColours(white, undefined), matchColours(white, white)]) {
      assert.deepEqual(colours.map(lightType).sort(), [false, true]);
    }
  });
});
