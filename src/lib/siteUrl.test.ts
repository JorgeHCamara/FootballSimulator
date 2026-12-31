import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { HREFLANG, ORGANIZATION_SAME_AS, SITE_X_URL, TWITTER_SITE, alternates, siteUrlFrom, twitterCard } from "./site.ts";

describe("the site's address (NEXT_PUBLIC_SITE_URL)", () => {
  it("unset or empty: footsimu.com (`vercel pull` writes a variable it can't read back as an empty string, issue #200)", () => {
    for (const value of [undefined, "", "   "]) assert.equal(siteUrlFrom(value), "https://footsimu.com", JSON.stringify(value));
  });

  it("set: as given, without a trailing slash", () => {
    assert.equal(siteUrlFrom("https://footsimu.com/"), "https://footsimu.com");
    assert.equal(siteUrlFrom(" https://preview.example "), "https://preview.example");
  });
});

describe("SEO entity signals and hreflang", () => {
  it("hreflang is en, pt, es and x-default on every path", () => {
    assert.deepEqual(HREFLANG, { en: "en", pt: "pt", es: "es" });
    for (const locale of ["en", "pt", "es"]) {
      const links = alternates(locale, "/career");
      assert.equal(links.canonical, `/${locale}/career`);
      assert.deepEqual(Object.keys(links.languages).sort(), ["en", "es", "pt", "x-default"]);
      assert.equal(links.languages.pt, "/pt/career");
      assert.equal(links.languages["x-default"], "/en/career");
    }
  });

  it("Twitter cards name @FootSimu and Organization sameAs points at the X profile", () => {
    assert.equal(TWITTER_SITE, "@FootSimu");
    assert.equal(SITE_X_URL, "https://x.com/FootSimu");
    assert.deepEqual([...ORGANIZATION_SAME_AS], ["https://x.com/FootSimu"]);
    assert.deepEqual(twitterCard({ title: "Title", description: "Description" }), {
      card: "summary_large_image",
      site: "@FootSimu",
      title: "Title",
      description: "Description",
    });
  });

  it("llms.txt covers Fan Leagues, Career Mode and all three language homes", () => {
    const text = readFileSync(new URL("../../public/llms.txt", import.meta.url), "utf8");
    assert.match(text, /^# FootSimu$/m);
    assert.match(text, /50\+/);
    assert.match(text, /10,000/);
    assert.match(text, /Career Mode/);
    assert.match(text, /^## Fan Leagues$/m);
    assert.match(text, /one point per country per day/);
    assert.match(text, /midnight UTC/);
    assert.match(text, /60 days/);
    assert.match(text, /Continental cups begin in Season 2/);
    assert.match(text, /Sudamericana/);
    for (const locale of ["en", "pt", "es"]) {
      for (const path of ["", "/career", "/fan-leagues"]) {
        assert.ok(text.includes(`(https://footsimu.com/${locale}${path})`), `${locale}${path}`);
      }
    }
    assert.doesNotMatch(text, /[—–]/);
  });
});
