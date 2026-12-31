import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  CAREER_CARD_SIZE,
  CAREER_SHARE_HANDLE,
  careerShareAbsoluteUrl,
  careerShareCopyText,
  careerShareDisplayUrl,
  careerSharePath,
  careerShareXHref,
} from "./careerShare.ts";

const DASHES = /[–—]/;
const EMOJI = /\p{Extended_Pictographic}/u;

describe("Career Card share helpers", () => {
  it("draws a 1200 by 630 social card", () => {
    assert.deepEqual(CAREER_CARD_SIZE, { width: 1200, height: 630 });
  });

  it("builds locale career URLs for EN, PT and ES", () => {
    for (const locale of ["en", "pt", "es"] as const) {
      assert.equal(careerSharePath(locale), `/${locale}/career`);
      assert.equal(careerShareDisplayUrl(locale), `footsimu.com/${locale}/career`);
      assert.equal(careerShareAbsoluteUrl(locale), `https://footsimu.com/${locale}/career`);
    }
    assert.equal(careerSharePath("fr"), "/en/career");
  });

  it("copies the share text with the career link", () => {
    assert.equal(
      careerShareCopyText("My FootSimu career: Jorginho, 412 apps.", "pt"),
      "My FootSimu career: Jorginho, 412 apps. footsimu.com/pt/career",
    );
    assert.equal(
      careerShareCopyText("Already has footsimu.com/en/career", "en"),
      "Already has footsimu.com/en/career",
    );
  });

  it("opens X with the career URL and handle, without emoji or dashes", () => {
    const text = `Jorginho finished a FootSimu career: 412 apps, 186 goals. ${CAREER_SHARE_HANDLE}`;
    const href = careerShareXHref(text, "es");
    assert.match(href, /^https:\/\/x\.com\/intent\/post\?/);
    assert.match(href, /footsimu.com%2Fes%2Fcareer/);
    assert.match(decodeURIComponent(href), /@FootSimu/);
    assert.doesNotMatch(text, DASHES);
    assert.doesNotMatch(text, EMOJI);
  });

  it("keeps Career Card share copy free of emoji and em dashes in EN, PT and ES", () => {
    for (const locale of ["en", "pt", "es"] as const) {
      const messages = JSON.parse(readFileSync(new URL(`../../../messages/${locale}.json`, import.meta.url), "utf8"));
      const card = messages.Career.legacy.card as Record<string, string>;
      for (const [key, value] of Object.entries(card)) {
        assert.equal(typeof value, "string", `${locale}.${key}`);
        assert.doesNotMatch(value, DASHES, `${locale}.${key}`);
        assert.doesNotMatch(value, EMOJI, `${locale}.${key}`);
        assert.doesNotMatch(value, /Foot Simu/, `${locale}.${key}`);
      }
      assert.match(card.shareText ?? "", /\{url\}/);
      assert.match(card.shareText ?? "", /@FootSimu/);
      assert.match(card.shareTextLive ?? "", /\{url\}/);
      assert.match(card.shareTextLive ?? "", /@FootSimu/);
      assert.doesNotMatch(card.shareText ?? "", /\/100/);
      assert.doesNotMatch(card.shareTextLive ?? "", /\/100/);
    }
  });

  it("shows the Career Legacy score without a /100 suffix", () => {
    const files = [
      "../../../src/components/career/CareerParts.tsx",
      "../../../src/components/career/CareerCard.tsx",
      "../../../src/components/career/drawCareerCard.ts",
      "../../../src/app/[locale]/career/career.module.css",
    ];
    for (const file of files) {
      const source = readFileSync(new URL(file, import.meta.url), "utf8");
      assert.doesNotMatch(source, /\/100/, file);
    }
  });

  it("draws peak OVR on the Career Share Card in EN, PT and ES", () => {
    const draw = readFileSync(new URL("../../../src/components/career/drawCareerCard.ts", import.meta.url), "utf8");
    const card = readFileSync(new URL("../../../src/components/career/CareerCard.tsx", import.meta.url), "utf8");
    const ring = readFileSync(new URL("../../../src/components/career/CareerParts.tsx", import.meta.url), "utf8");
    assert.match(draw, /write\(career\.peakOvr, 36, 286, 78, mint, 220\)/);
    assert.match(draw, /write\(t\("ovr"\), 48 \+ scoreWidth, 282, 28, muted/);
    assert.match(draw, /write\(t\("legacy\.card\.peak"\)\.toUpperCase\(\)/);
    assert.doesNotMatch(draw, /legacy\.card\.legacy|legacy\.card\.snapshot|end\.peakOvr/);
    assert.match(draw, /write\(total, x \+ col \/ 2, 466, 32, white, col - 12, "center"\)/);
    assert.match(card, /\$\{career\.peakOvr\} \$\{t\("ovr"\)\}/);
    assert.match(ring, /<strong data-testid="legacy-score">\{score\}<\/strong>/);
    assert.doesNotMatch(ring, /legacy-score">\{score\}<\/strong>.*OVR/);
    const peaks = { en: "Career peak", pt: "Auge da carreira", es: "Pico de carrera" } as const;
    for (const locale of ["en", "pt", "es"] as const) {
      const messages = JSON.parse(readFileSync(new URL(`../../../messages/${locale}.json`, import.meta.url), "utf8"));
      assert.equal(messages.Career.ovr, "OVR", locale);
      assert.equal(messages.Career.legacy.card.peak, peaks[locale], locale);
      assert.doesNotMatch(messages.Career.legacy.card.peak, /OVR/i);
      assert.equal(messages.Career.legacy.card.legacy, undefined, locale);
      assert.equal(messages.Career.legacy.card.snapshot, undefined, locale);
    }
  });
});
