import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compactKickoff, longKickoff, utcOffsetLabel } from "./kickoffText.ts";

describe("kick-off text: the server's (hydrated as it is)", () => {
  it("the zone as a UTC offset from numbers, through daylight saving", () => {
    assert.equal(utcOffsetLabel(new Date("2026-12-01T20:00:00Z"), "Europe/London"), "UTC");
    assert.equal(utcOffsetLabel(new Date("2026-08-15T14:00:00Z"), "Europe/London"), "UTC+1");
    assert.equal(utcOffsetLabel(new Date("2026-12-01T20:00:00Z"), "Europe/Madrid"), "UTC+1");
    assert.equal(utcOffsetLabel(new Date("2026-12-01T20:00:00Z"), "America/Sao_Paulo"), "UTC−3");
    assert.equal(utcOffsetLabel(new Date("2026-12-01T20:00:00Z"), "Asia/Kolkata"), "UTC+5:30");
    assert.equal(utcOffsetLabel(new Date("2026-12-01T20:00:00Z"), "Asia/Tokyo"), "UTC+9");
  });

  it("no zone name from Intl in the server's forms (Node and browsers name zones differently)", () => {
    const compact = compactKickoff("2026-12-01T20:00:00Z", "en-GB", "Europe/London", "offset");
    assert.deepEqual(compact, { day: "Tue 1 Dec", time: "20:00 UTC" });
    assert.equal(compactKickoff("2026-12-02T00:30:00Z", "pt", "America/Sao_Paulo", "offset").time, "21:30 UTC−3");
    assert.match(longKickoff("2026-11-29T15:00:00Z", "en-GB", "Europe/London", "offset"), /^Sunday,? 29 November 2026 · 15:00 UTC$/);
    assert.doesNotMatch(longKickoff("2026-11-29T15:00:00Z", "es", "Europe/Madrid", "offset"), /CET|GMT/);
    assert.match(longKickoff("2026-11-29T15:00:00Z", "es", "Europe/Madrid", "offset"), /16:00 UTC\+1$/);
    assert.match(longKickoff("2026-11-29T15:00:00Z", "en-GB", "Asia/Tokyo", "none"), /00:00$/, "midnight as 00:00, not 24:00");
  });
});
