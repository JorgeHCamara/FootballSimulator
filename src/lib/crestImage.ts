import type { ImageLoaderProps } from "next/image";

/*
 * Club crests at the size they're drawn. ESPN's crests are 500×500 PNGs drawn
 * at 16–56px, so a page of them downloaded about 30 KB each for a 22px badge
 * (Lighthouse: "Improve image delivery"). ESPN serves every crest through its
 * own resizer too, at any size, so TeamBadge asks it for the size drawn (and
 * twice that for sharp screens) through next/image's `getImageProps` with this
 * loader: the sizing and lazy loading are next/image's, the resizing ESPN's,
 * and Vercel's image optimisation (billed per transformation) isn't used at
 * all. Any other crest (the site's own files in /crests, football-data.org's)
 * is drawn as it is.
 */

/** An ESPN crest ("https://a.espncdn.com/i/teamlogos/soccer/500/359.png"): its path on ESPN's CDN. */
const ESPN_CREST = /^https:\/\/a\.espncdn\.com(\/i\/teamlogos\/[A-Za-z0-9_/.-]+\.png)$/;

export const isEspnCrest = (src: string) => ESPN_CREST.test(src);

/** The loader: ESPN's resizer at `width` (square: crests are square), or the crest itself. */
export function crestLoader({ src, width }: Pick<ImageLoaderProps, "src" | "width">): string {
  const path = ESPN_CREST.exec(src)?.[1];
  return path ? `https://a.espncdn.com/combiner/i?img=${path}&w=${width}&h=${width}` : src;
}
