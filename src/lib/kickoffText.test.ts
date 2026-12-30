import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compactKickoffText, kickoffText, matchCardDate, utcOffsetMinutes, zoneLabel } from "./kickoffText.ts";

/*
 * The match page's kick-off (src/components/LocalKickoff.tsx) is rendered on
 * the server and again in the browser before it hydrates: the two must be the
 * same text (React #418 otherwise), whatever ICU data each side has.
 */

describe("a match's kick-off text", () => {
  it("the zone's offset from UTC at that moment, summer time included", () => {
    assert.equal(utcOffsetMinutes(new Date("2026-11-30T20:00:00Z"), "Europe/London"), 0);
    assert.equal(utcOffsetMinutes(new Date("2026-07-30T20:00:00Z"), "Europe/London"), 60);
    assert.equal(utcOffsetMinutes(new Date("2026-11-30T20:00:00Z"), "Europe/Madrid"), 60);
    assert.equal(utcOffsetMinutes(new Date("2026-11-30T20:00:00Z"), "America/Sao_Paulo"), -180);
    assert.equal(utcOffsetMinutes(new Date("2026-11-30T20:00:00Z"), "America/New_York"), -300);
    assert.equal(utcOffsetMinutes(new Date("2026-11-30T20:00:00Z"), "Asia/Kolkata"), 330);
    assert.equal(utcOffsetMinutes(new Date("2026-11-30T20:00:00Z"), "Asia/Tokyo"), 540);
    // Midnight in the zone (an hour "24" would be a day off).
    assert.equal(utcOffsetMinutes(new Date("2026-11-30T23:00:00Z"), "Europe/Madrid"), 60);
  });

  it("FootSimu's own zone label: GMT, GMT+1, GMT-3, GMT+5:30", () => {
    assert.equal(zoneLabel(0), "GMT");
    assert.equal(zoneLabel(60), "GMT+1");
    assert.equal(zoneLabel(-180), "GMT-3");
    assert.equal(zoneLabel(330), "GMT+5:30");
    assert.equal(zoneLabel(-210), "GMT-3:30");
  });

  it("the same label in EN, PT and ES (ICU printed GMT, GMT+0 and GMT)", () => {
    const iso = "2026-11-30T20:00:00Z";
    assert.match(kickoffText(iso, "en-GB", "Europe/London", true), / · 20:00 GMT$/);
    assert.match(kickoffText(iso, "pt", "Europe/London", true), / · 20:00 GMT$/);
    assert.match(kickoffText(iso, "es", "Europe/London", true), / · 20:00 GMT$/);
    for (const locale of ["en-GB", "pt", "es"]) {
      assert.match(kickoffText(iso, locale, "Europe/Madrid", true), / · 21:00 GMT\+1$/, locale);
      assert.match(kickoffText(iso, locale, "America/Sao_Paulo", true), / · 17:00 GMT-3$/, locale);
    }
    assert.equal(kickoffText(iso, "en-GB", "Europe/London", true), "Monday, 30 November 2026 · 20:00 GMT");
    // The visitor's own time: no label (the page adds "your time").
    assert.equal(kickoffText(iso, "en-GB", "Europe/London", false), "Monday, 30 November 2026 · 20:00");
  });

  it("never asks ICU for a zone name: the text doesn't depend on it", () => {
    const Real = Intl.DateTimeFormat;
    const asked: unknown[] = [];
    // An ICU whose zone names are made up: if any were used, the text would show it.
    const Spy = function (this: unknown, locale?: string | string[], options?: Intl.DateTimeFormatOptions) {
      if (options?.timeZoneName) asked.push(options.timeZoneName);
      return new Real(locale, options);
    } as unknown as typeof Intl.DateTimeFormat;
    Object.assign(Spy, Real);
    Intl.DateTimeFormat = Spy;
    try {
      for (const locale of ["en-GB", "pt", "es"]) for (const zone of ["Europe/London", "Europe/Madrid", "America/Sao_Paulo"]) kickoffText("2026-11-30T20:00:00Z", locale, zone, true);
    } finally {
      Intl.DateTimeFormat = Real;
    }
    assert.deepEqual(asked, []);
  });

  it("the compact form (the home page's Next up): the day, then the time with FootSimu's label", () => {
    assert.deepEqual(compactKickoffText("2026-12-01T20:00:00Z", "en-GB", "Europe/London"), { day: "Tue 1 Dec", time: "20:00 GMT" });
    assert.equal(compactKickoffText("2026-12-01T20:00:00Z", "es", "Europe/Madrid").time, "21:00 GMT+1");
    assert.equal(compactKickoffText("2026-12-02T00:30:00Z", "pt", "America/Sao_Paulo").time, "21:30 GMT-3");
    assert.equal(compactKickoffText("2026-12-01T20:00:00Z", "en-GB", "Asia/Tokyo").time, "05:00 GMT+9");
  });

  it("the compact form asks ICU for no zone name either, in EN, PT and ES", () => {
    const Real = Intl.DateTimeFormat;
    const asked: unknown[] = [];
    const Spy = function (this: unknown, locale?: string | string[], options?: Intl.DateTimeFormatOptions) {
      if (options?.timeZoneName) asked.push(options.timeZoneName);
      return new Real(locale, options);
    } as unknown as typeof Intl.DateTimeFormat;
    Object.assign(Spy, Real);
    Intl.DateTimeFormat = Spy;
    try {
      for (const locale of ["en-GB", "pt", "es"]) for (const zone of ["Europe/London", "Europe/Madrid", "America/Sao_Paulo", "Asia/Kolkata"]) compactKickoffText("2026-11-30T20:00:00Z", locale, zone);
    } finally {
      Intl.DateTimeFormat = Real;
    }
    assert.deepEqual(asked, []);
    // Half-hour zones and summer time, as the match page's form.
    assert.equal(compactKickoffText("2026-11-30T20:00:00Z", "en-GB", "Asia/Kolkata").time, "01:30 GMT+5:30");
    assert.equal(compactKickoffText("2026-07-30T20:00:00Z", "en-GB", "Europe/London").time, "21:00 GMT+1");
  });
});

describe("match share dates", () => {
  it("uses the calendar day in the league even when UTC is already tomorrow", () => {
    const iso = "2026-12-31T00:30:00Z";
    assert.equal(matchCardDate(iso, "en-GB", "America/Sao_Paulo", false), "Wed 30 Dec 2026");
    assert.equal(matchCardDate(iso, "en-GB", "Europe/London", false), "Thu 31 Dec 2026");
  });

  it("omits kickoff time and zone in all languages, with and without a result", () => {
    for (const locale of ["en-GB", "pt", "es"]) {
      for (const played of [true, false]) {
        const date = matchCardDate("2026-12-30T19:30:00Z", locale, "Europe/London", played);
        assert.match(date, /30 .*2026$/);
        assert.doesNotMatch(date, /:|GMT|UTC/);
      }
    }
  });
});
