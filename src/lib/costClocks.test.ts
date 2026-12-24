import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { fetchEspnDays, monthsBetween, type EspnEvent } from "./espn.ts";
import { LONG_SAFETY_NET_SECONDS, SAFETY_NET_SECONDS, safetyNetSeconds } from "./costChoices.ts";
import { QUIZ_KEEP_SECONDS, QUIZ_ROLLOVER_SECONDS, quizDate, quizKeepSeconds } from "./quizPage.ts";

const event = (id: number, date: string, name: string, state: string, completed: boolean, score?: [string, string]): EspnEvent => ({
  id: String(id),
  date,
  status: { type: { name, state, completed } },
  competitions: [{ competitors: [{ homeAway: "home", team: { id: "1", displayName: "A" }, ...(score ? { score: score[0] } : {}) }, { homeAway: "away", team: { id: "2", displayName: "B" }, ...(score ? { score: score[1] } : {}) }] }],
});

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
/** ESPN's scoreboard, answering each request from its URL; the requests made are recorded. */
function scoreboard(answer: (url: string) => { status: number; events?: EspnEvent[] }): { urls: string[]; inits: (RequestInit | undefined)[] } {
  const seen = { urls: [] as string[], inits: [] as (RequestInit | undefined)[] };
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    seen.urls.push(url);
    seen.inits.push(init);
    const { status, events } = answer(url);
    return new Response(JSON.stringify(status === 200 ? { events } : { code: status }), { status });
  }) as typeof fetch;
  return seen;
}

describe("the small ESPN feed", () => {
  const from = Date.parse("2026-11-09T12:00:00Z");

  it("a few days of one league by day range, a day either side", async () => {
    const seen = scoreboard(() => ({ status: 200, events: [event(1, "2026-11-09T20:00Z", "STATUS_SCHEDULED", "pre", false)] }));
    assert.equal((await fetchEspnDays("eng.1", from - 2 * 86_400_000, from + 7_200_000)).length, 1);
    assert.equal(seen.urls.length, 1);
    assert.match(seen.urls[0]!, /\/eng\.1\/scoreboard\?dates=20261106-20261110&limit=300$/);
  });

  it("by calendar month when ESPN refuses the range, each event once", async () => {
    const seen = scoreboard((url) => (/dates=\d{8}-/.test(url) ? { status: 400 } : { status: 200, events: [event(1, "2026-11-30T20:00Z", "STATUS_SCHEDULED", "pre", false), event(url.includes("202612") ? 2 : 1, "2026-12-01T20:00Z", "STATUS_SCHEDULED", "pre", false)] }));
    const events = await fetchEspnDays("eng.1", Date.parse("2026-11-30T12:00:00Z"), Date.parse("2026-11-30T20:00:00Z"));
    assert.deepEqual(seen.urls.slice(1).map((u) => /dates=(\d+)/.exec(u)![1]), ["202611", "202612"]);
    assert.deepEqual(events.map((e) => e.id).sort(), ["1", "2"]);
    assert.deepEqual(monthsBetween(Date.parse("2026-12-30T00:00:00Z"), Date.parse("2027-01-02T00:00:00Z")), ["202612", "202701"]);
    assert.deepEqual(monthsBetween(from, from), ["202611"]);
  });

  it("any other failure is an error: the caller then downloads the season, as before", async () => {
    scoreboard(() => ({ status: 503 }));
    await assert.rejects(fetchEspnDays("eng.1", from, from));
  });
});

describe("the quiz page's clock", () => {
  it("six hours at most, and never past the UTC day by more than a minute", () => {
    assert.equal(quizKeepSeconds(new Date("2026-11-11T08:00:00Z")), QUIZ_KEEP_SECONDS);
    assert.equal(quizKeepSeconds(new Date("2026-11-11T18:00:00Z")), QUIZ_KEEP_SECONDS, "exactly six hours left");
    assert.equal(quizKeepSeconds(new Date("2026-11-11T20:00:00Z")), 4 * 3600 + QUIZ_ROLLOVER_SECONDS);
    assert.equal(quizKeepSeconds(new Date("2026-11-11T23:59:30Z")), 30 + QUIZ_ROLLOVER_SECONDS);
    assert.equal(quizKeepSeconds(new Date("2026-11-12T00:00:00Z")), QUIZ_KEEP_SECONDS, "the new day's page");
    // Whenever it's built, the page is due again within a minute of the next UTC midnight (or earlier).
    for (let hour = 0; hour < 24; hour++) {
      const built = Date.parse("2026-11-11T00:17:00Z") + hour * 3_600_000;
      const due = built + quizKeepSeconds(new Date(built)) * 1000;
      assert.ok(due <= Date.parse("2026-11-12T00:01:00Z") || quizDate(new Date(due)) === "2026-11-11", `built at ${hour}h`);
    }
  });

  it("with the refresh job on (the 24-hour net, #219) it runs to the UTC day's end, not six hours: one rebuild a day without results", () => {
    assert.equal(quizKeepSeconds(new Date("2026-11-11T08:00:00Z"), LONG_SAFETY_NET_SECONDS), 16 * 3600 + QUIZ_ROLLOVER_SECONDS);
    assert.equal(quizKeepSeconds(new Date("2026-11-12T00:00:00Z"), LONG_SAFETY_NET_SECONDS), LONG_SAFETY_NET_SECONDS, "a day, never more than the net");
    assert.equal(quizKeepSeconds(new Date("2026-11-11T08:00:00Z"), SAFETY_NET_SECONDS), SAFETY_NET_SECONDS, "without the job, as before");
    assert.equal(quizKeepSeconds(new Date("2026-11-11T08:00:00Z")), safetyNetSeconds(), "the default is the net in force");
  });
});
