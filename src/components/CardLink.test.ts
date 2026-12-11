import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CARD_LINK_REL, CardLink } from "./CardLink.ts";

/*
 * Issue #284: ShareCardBlock's card (on club pages and in a report's movers) links to the card image, which isn't a
 * page and costs a function run to draw; crawlers aren't asked to follow it. The link opens in a new tab and the image
 * still loads lazily, in every language.
 */

const messages = (lang: string) => JSON.parse(readFileSync(new URL(`../../messages/${lang}.json`, import.meta.url), "utf8"));
const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");
/** Finds a message by key anywhere in a language's messages. */
const message = (tree: unknown, key: string): string | undefined => {
  if (!tree || typeof tree !== "object") return undefined;
  for (const [k, v] of Object.entries(tree)) {
    if (k === key && typeof v === "string") return v;
    const found = message(v, key);
    if (found) return found;
  }
  return undefined;
};

describe("the card link (issue #284)", () => {
  for (const lang of ["en", "pt", "es"]) {
    it(`${lang}: the club card and the movers card are linked with nofollow, noopener and a new tab; the image stays lazy`, () => {
      const m = messages(lang);
      const cards = [
        { imagePath: `/${lang}/premier-league/team/arsenal/opengraph-image`, alt: fill(message(m, "shareCardAlt")!, { club: "Arsenal" }), testId: "club-share-card" },
        { imagePath: `/${lang}/premier-league/odds/12/movers-image`, alt: fill(message(m, "moversCardAlt")!, { league: "Premier League", round: "12" }), testId: "movers-card" },
      ];
      for (const card of cards) {
        assert.ok(card.alt.length > 10, `${lang}: its alt text`);
        const html = renderToStaticMarkup(createElement(CardLink, { ...card, className: "block" }));
        const link = html.match(/^<a [^>]*>/)?.[0] ?? "";
        assert.match(link, / rel="nofollow noopener"/);
        assert.match(link, / target="_blank"/);
        assert.match(link, new RegExp(` href="${card.imagePath}"`));
        assert.match(html, new RegExp(`<img src="${card.imagePath}" alt="${card.alt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "&#x27;")}" width="1200" height="630" loading="lazy" decoding="async"`));
        assert.match(html, new RegExp(`data-testid="${card.testId}-image"`));
      }
    });
  }

  it("is the link ShareCardBlock draws, and the share menu's download link to the card has nofollow too", () => {
    assert.equal(CARD_LINK_REL, "nofollow noopener");
    const block = readFileSync(new URL("./ShareCardBlock.tsx", import.meta.url), "utf8");
    assert.match(block, /<CardLink imagePath=\{share\.imagePath\}/);
    assert.doesNotMatch(block, /<a /, "no other link to the card");
    const menu = readFileSync(new URL("./ShareMenu.tsx", import.meta.url), "utf8");
    assert.match(menu, /href=\{imagePath\} download=\{imageName\} rel=\{CARD_LINK_REL\}/);
  });
});
