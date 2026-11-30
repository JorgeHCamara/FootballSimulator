import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { describe, it } from "node:test";

// Next's server sets this before any of its storage modules load; a plain Node test has to.
(
  globalThis as { AsyncLocalStorage?: typeof AsyncLocalStorage }
).AsyncLocalStorage ??= AsyncLocalStorage;
const { workUnitAsyncStorage } =
  await import("next/dist/server/app-render/work-unit-async-storage.external.js");
const { untracked } = await import("./untrackedRead.ts");

/*
 * The home page reads its leagues' entries untracked (src/lib/untrackedRead.ts):
 * outside the render's work-unit store, where Next collects a page's tags. This
 * pins the Next internals it relies on: a Next that moves or renames them fails
 * here (and e2e/cost.cjs checks the built page's tags).
 */
describe("untracked reads", () => {
  it("run outside the render's work-unit store, across awaits, and give back the result", async () => {
    const store = { type: "prerender-legacy", tags: [] } as never;
    const seen = await workUnitAsyncStorage.run(store, async () => {
      const inside = workUnitAsyncStorage.getStore();
      const out = await untracked(async () => {
        await new Promise((r) => setTimeout(r, 1));
        return workUnitAsyncStorage.getStore();
      });
      const after = workUnitAsyncStorage.getStore();
      return { inside, out, after };
    });
    assert.equal(seen.inside, store, "the render's store");
    assert.equal(
      seen.out,
      undefined,
      "none inside untracked, even after an await",
    );
    assert.equal(seen.after, store, "the render's store again after it");
    assert.equal(await untracked(async () => 42), 42);
  });
});
