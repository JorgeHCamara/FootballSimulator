// Icons from Lucide (https://lucide.dev), copied as SVG data (the npm package
// isn't needed for this handful). Lucide is under the ISC License:
//   ISC License
//
//   Copyright (c) 2026 Lucide Icons and Contributors
//
//   Permission to use, copy, modify, and/or distribute this software for any
//   purpose with or without fee is hereby granted, provided that the above
//   copyright notice and this permission notice appear in all copies.
//
//   THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
//   WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
//   MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
//   ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
//   WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
//   ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
//   OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
//
//   ---
//
//   The following Lucide icons are derived from the Feather project:
//
//   airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out
//
//   The MIT License (MIT) (for the icons listed above)
//
//   Copyright (c) 2013-present Cole Bemis
//
//   Permission is hereby granted, free of charge, to any person obtaining a copy
//   of this software and associated documentation files (the "Software"), to deal
//   in the Software without restriction, including without limitation the rights
//   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
//   copies of the Software, and to permit persons to whom the Software is
//   furnished to do so, subject to the following conditions:
//
//   The above copyright notice and this permission notice shall be included in all
//   copies or substantial portions of the Software.
//
//   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
//   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
//   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
//   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
//   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
//   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
//   SOFTWARE.

import type { SVGProps } from "react";

type IconNode = readonly (readonly [string, Readonly<Record<string, string>>])[];

const ICONS = {
  "arrow-down": [["path", {"d": "M12 5v14"}], ["path", {"d": "m19 12-7 7-7-7"}]],
  "arrow-right": [["path", {"d": "M5 12h14"}], ["path", {"d": "m12 5 7 7-7 7"}]],
  "arrow-up": [["path", {"d": "m5 12 7-7 7 7"}], ["path", {"d": "M12 19V5"}]],
  "calendar-check": [["path", {"d": "M8 2v4"}], ["path", {"d": "M16 2v4"}], ["rect", {"width": "18", "height": "18", "x": "3", "y": "4", "rx": "2"}], ["path", {"d": "M3 10h18"}], ["path", {"d": "m9 16 2 2 4-4"}]],
  "calendar-days": [["path", {"d": "M8 2v3"}], ["path", {"d": "M16 2v3"}], ["rect", {"x": "3", "y": "3", "width": "18", "height": "18", "rx": "2"}], ["path", {"d": "M3 9h18"}], ["path", {"d": "M8 13h.01"}], ["path", {"d": "M12 13h.01"}], ["path", {"d": "M16 13h.01"}], ["path", {"d": "M8 17h.01"}], ["path", {"d": "M12 17h.01"}], ["path", {"d": "M16 17h.01"}]],
  "chart-column": [["path", {"d": "M3 3v16a2 2 0 0 0 2 2h16"}], ["path", {"d": "M18 17V9"}], ["path", {"d": "M13 17V5"}], ["path", {"d": "M8 17v-3"}]],
  "check": [["path", {"d": "M20 6 9 17l-5-5"}]],
  "chevron-down": [["path", {"d": "m6 9 6 6 6-6"}]],
  "chevron-left": [["path", {"d": "m15 18-6-6 6-6"}]],
  "chevron-right": [["path", {"d": "m9 18 6-6-6-6"}]],
  "circle-help": [["circle", {"cx": "12", "cy": "12", "r": "10"}], ["path", {"d": "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"}], ["path", {"d": "M12 17h.01"}]],
  "clock": [["circle", {"cx": "12", "cy": "12", "r": "10"}], ["path", {"d": "M12 6v6l4 2"}]],
  "dices": [["rect", {"width": "12", "height": "12", "x": "2", "y": "10", "rx": "2", "ry": "2"}], ["path", {"d": "m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6"}], ["path", {"d": "M6 18h.01"}], ["path", {"d": "M10 14h.01"}], ["path", {"d": "M15 6h.01"}], ["path", {"d": "M18 9h.01"}]],
  "download": [["path", {"d": "M12 15V3"}], ["path", {"d": "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}], ["path", {"d": "m7 10 5 5 5-5"}]],
  "ellipsis": [["circle", {"cx": "12", "cy": "12", "r": "1"}], ["circle", {"cx": "19", "cy": "12", "r": "1"}], ["circle", {"cx": "5", "cy": "12", "r": "1"}]],
  "equal": [["path", {"d": "M5 9h14"}], ["path", {"d": "M5 15h14"}]],
  "fast-forward": [["polygon", {"points": "13 19 22 12 13 5 13 19"}], ["polygon", {"points": "2 19 11 12 2 5 2 19"}]],
  "flag": [["path", {"d": "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"}], ["line", {"x1": "4", "x2": "4", "y1": "22", "y2": "15"}]],
  "gamepad-2": [["line", {"x1": "6", "x2": "10", "y1": "11", "y2": "11"}], ["line", {"x1": "8", "x2": "8", "y1": "9", "y2": "13"}], ["line", {"x1": "15", "x2": "15.01", "y1": "12", "y2": "12"}], ["line", {"x1": "18", "x2": "18.01", "y1": "10", "y2": "10"}], ["path", {"d": "M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"}]],
  "git-compare-arrows": [["circle", {"cx": "5", "cy": "6", "r": "3"}], ["path", {"d": "M12 6h5a2 2 0 0 1 2 2v7"}], ["path", {"d": "m15 9-3-3 3-3"}], ["circle", {"cx": "19", "cy": "18", "r": "3"}], ["path", {"d": "M12 18H7a2 2 0 0 1-2-2V9"}], ["path", {"d": "m9 15 3 3-3 3"}]],
  "globe": [["circle", {"cx": "12", "cy": "12", "r": "10"}], ["path", {"d": "M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"}], ["path", {"d": "M2 12h20"}]],
  "goal": [["path", {"d": "M12 13V2l8 4-8 4"}], ["path", {"d": "M20.561 10.222a9 9 0 1 1-12.55-5.29"}], ["path", {"d": "M8.002 9.997a5 5 0 1 0 8.9 2.02"}]],
  "history": [["path", {"d": "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"}], ["path", {"d": "M3 3v5h5"}], ["path", {"d": "M12 7v5l4 2"}]],
  "house": [["path", {"d": "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"}], ["path", {"d": "M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"}]],
  "image": [["rect", {"width": "18", "height": "18", "x": "3", "y": "3", "rx": "2", "ry": "2"}], ["circle", {"cx": "9", "cy": "9", "r": "2"}], ["path", {"d": "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"}]],
  "info": [["circle", {"cx": "12", "cy": "12", "r": "10"}], ["path", {"d": "M12 16v-4"}], ["path", {"d": "M12 8h.01"}]],
  "layout-grid": [["rect", {"width": "7", "height": "7", "x": "3", "y": "3", "rx": "1"}], ["rect", {"width": "7", "height": "7", "x": "14", "y": "3", "rx": "1"}], ["rect", {"width": "7", "height": "7", "x": "14", "y": "14", "rx": "1"}], ["rect", {"width": "7", "height": "7", "x": "3", "y": "14", "rx": "1"}]],
  "link": [["path", {"d": "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"}], ["path", {"d": "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"}]],
  "list-ordered": [["path", {"d": "M11 5h10"}], ["path", {"d": "M11 12h10"}], ["path", {"d": "M11 19h10"}], ["path", {"d": "M4 4h1v5"}], ["path", {"d": "M4 9h2"}], ["path", {"d": "M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02"}]],
  "loader-circle": [["path", {"d": "M21 12a9 9 0 1 1-6.219-8.56"}]],
  "map-pin": [["path", {"d": "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"}], ["circle", {"cx": "12", "cy": "10", "r": "3"}]],
  "menu": [["path", {"d": "M4 5h16"}], ["path", {"d": "M4 12h16"}], ["path", {"d": "M4 19h16"}]],
  "message-circle": [["path", {"d": "M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"}]],
  "messages-square": [["path", {"d": "M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"}], ["path", {"d": "M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-1"}]],
  "minus": [["path", {"d": "M5 12h14"}]],
  "pencil-line": [["path", {"d": "M12 20h9"}], ["path", {"d": "M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"}], ["path", {"d": "m15 5 3 3"}]],
  "plane": [["path", {"d": "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"}]],
  "play": [["polygon", {"points": "6 3 20 12 6 21 6 3"}]],
  "plus": [["path", {"d": "M5 12h14"}], ["path", {"d": "M12 5v14"}]],
  "rotate-ccw": [["path", {"d": "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"}], ["path", {"d": "M3 3v5h5"}]],
  "search": [["circle", {"cx": "11", "cy": "11", "r": "8"}], ["path", {"d": "m21 21-4.3-4.3"}]],
  "send": [["path", {"d": "M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"}], ["path", {"d": "m21.854 2.147-10.94 10.939"}]],
  "share": [["path", {"d": "M12 2v13"}], ["path", {"d": "m16 6-4-4-4 4"}], ["path", {"d": "M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"}]],
  "share-2": [["circle", {"cx": "18", "cy": "5", "r": "3"}], ["circle", {"cx": "6", "cy": "12", "r": "3"}], ["circle", {"cx": "18", "cy": "19", "r": "3"}], ["line", {"x1": "8.59", "x2": "15.42", "y1": "13.51", "y2": "17.49"}], ["line", {"x1": "15.41", "x2": "8.59", "y1": "6.51", "y2": "10.49"}]],
  "shield": [["path", {"d": "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"}]],
  "shuffle": [["path", {"d": "m18 14 4 4-4 4"}], ["path", {"d": "m18 2 4 4-4 4"}], ["path", {"d": "M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22"}], ["path", {"d": "M2 6h1.972a4 4 0 0 1 3.6 2.2"}], ["path", {"d": "M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45"}]],
  "sparkles": [["path", {"d": "M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"}], ["path", {"d": "M20 3v4"}], ["path", {"d": "M22 5h-4"}], ["path", {"d": "M4 17v2"}], ["path", {"d": "M5 18H3"}]],
  "table": [["path", {"d": "M12 3v18"}], ["rect", {"width": "18", "height": "18", "x": "3", "y": "3", "rx": "2"}], ["path", {"d": "M3 9h18"}], ["path", {"d": "M3 15h18"}]],
  "table-2": [["path", {"d": "M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18"}]],
  "target": [["circle", {"cx": "12", "cy": "12", "r": "10"}], ["circle", {"cx": "12", "cy": "12", "r": "6"}], ["circle", {"cx": "12", "cy": "12", "r": "2"}]],
  "thumbs-up": [["path", {"d": "M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"}], ["path", {"d": "M7 10v12"}]],
  "trending-down": [["path", {"d": "M16 17h6v-6"}], ["path", {"d": "m22 17-8.5-8.5-5 5L2 7"}]],
  "trending-up": [["path", {"d": "M16 7h6v6"}], ["path", {"d": "m22 7-8.5 8.5-5-5L2 17"}]],
  "trophy": [["path", {"d": "M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2"}], ["path", {"d": "M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2"}], ["path", {"d": "M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3"}], ["path", {"d": "M4 22h16"}], ["path", {"d": "M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z"}], ["path", {"d": "M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3"}]],
  "undo-2": [["path", {"d": "M9 14 4 9l5-5"}], ["path", {"d": "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"}]],
  "x": [["path", {"d": "M18 6 6 18"}], ["path", {"d": "m6 6 12 12"}]],
} as const satisfies Record<string, IconNode>;

export type IconName = keyof typeof ICONS;

const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * Every icon in one SVG file (/icons.svg, src/app/icons.svg/route.ts), each a
 * group by its name. A page drew each icon's paths inline, in its HTML and
 * again in its RSC data for a server-rendered one: sixty on a league page. They
 * are referenced with <use> instead (the stroke, its width and colour come
 * from the <svg> around it, as before), one file the browser and the CDN keep.
 */
export function iconSprite(): string {
  const groups = Object.entries(ICONS).map(
    ([name, node]) => `<g id="${name}">${(node as IconNode).map(([tag, attrs]) => `<${tag}${Object.entries(attrs).map(([k, v]) => ` ${k}="${escape(v)}"`).join("")}/>`).join("")}</g>`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg">${groups.join("")}</svg>`;
}

/** FNV-1a of the icons' shapes: the sprite's version (the same in the browser and on the server). */
function version(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

/** The sprite's address, versioned by its contents: a changed icon is a new address, so browsers can keep it for a year. */
export const ICON_SPRITE_URL = `/icons.svg?v=${version(JSON.stringify(ICONS))}`;

/**
 * A Lucide icon: 24×24, drawn with the current text colour. Decorative
 * (aria-hidden) unless given a `title`.
 */
export function Icon({ name, size = 18, strokeWidth = 2, title, className, ...props }: { name: IconName; size?: number; strokeWidth?: number; title?: string } & Omit<SVGProps<SVGSVGElement>, "name">) {
  // Its fill, stroke colour and caps from the .icon class (src/app/globals.css), not five attributes on every icon.
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      strokeWidth={strokeWidth}
      {...(title ? { role: "img", "aria-label": title } : { "aria-hidden": true })}
      focusable="false"
      data-icon={name}
      className={className ? `icon ${className}` : "icon"}
      {...props}
    >
      {title && <title>{title}</title>}
      <use href={`${ICON_SPRITE_URL}#${name}`} />
    </svg>
  );
}
