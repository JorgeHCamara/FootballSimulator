import type { FlagCode } from "../config/leagues.ts";
import { flagSpriteUrl } from "../lib/flagSprite.tsx";

/**
 * A flag from the site's flag sprite (/flags.svg, as the footer draws them):
 * one <use> instead of the flag's shapes inline, for lists that repeat flags
 * (the home page's chips and competitions). Server-only (the sprite's address
 * is worked out from its contents).
 */
export function SpriteFlag({ code, width, height = Math.round((width * 2) / 3), className = "" }: { code: FlagCode; width: number; height?: number; className?: string }) {
  return (
    <svg viewBox="0 0 30 20" width={width} height={height} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" className={`shrink-0 rounded-[3px] shadow-[0_0_0_1px_rgb(0_0_0/0.08)] ${className}`}>
      <use href={`${flagSpriteUrl()}#${code}`} />
    </svg>
  );
}
