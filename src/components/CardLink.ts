import { createElement as h } from "react";

/*
 * Written with createElement (no JSX) so the unit tests can render it.
 */

/**
 * How a link to a card image is marked (issue #284): it opens in a new tab,
 * and crawlers aren't asked to follow it. A card isn't a page and isn't in
 * the sitemap, and drawing one costs a function run (the movers card most of
 * all) whenever the CDN doesn't have it.
 */
export const CARD_LINK_REL = "nofollow noopener";

/**
 * A card, shown as it will look, linking to the card itself (ShareCardBlock):
 * the image loads when it scrolls into view.
 */
export function CardLink({ imagePath, alt, testId, className }: { imagePath: string; alt: string; testId: string; className: string }) {
  return h(
    "a",
    { href: imagePath, target: "_blank", rel: CARD_LINK_REL, className },
    h("img", {
      src: imagePath,
      alt,
      width: 1200,
      height: 630,
      loading: "lazy",
      decoding: "async",
      className: "block aspect-[1200/630] h-auto w-full bg-pitch-700",
      "data-testid": `${testId}-image`,
    }),
  );
}
