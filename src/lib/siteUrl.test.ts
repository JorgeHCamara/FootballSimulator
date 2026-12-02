import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { siteUrlFrom } from "./site.ts";

describe("the site's address (NEXT_PUBLIC_SITE_URL)", () => {
  it("unset or empty: footsimu.com (`vercel pull` writes a variable it can't read back as an empty string, issue #200)", () => {
    for (const value of [undefined, "", "   "]) assert.equal(siteUrlFrom(value), "https://footsimu.com", JSON.stringify(value));
  });

  it("set: as given, without a trailing slash", () => {
    assert.equal(siteUrlFrom("https://footsimu.com/"), "https://footsimu.com");
    assert.equal(siteUrlFrom(" https://preview.example "), "https://preview.example");
  });
});
