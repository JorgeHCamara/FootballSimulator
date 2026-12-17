import type { FlagCode } from "../config/leagues.ts";

/** Every flag drawn here (the footer's sprite, src/lib/flagSprite.tsx, holds them all). */
export const FLAG_CODES = ["gb-eng", "es", "de", "it", "fr", "pt", "nl", "br", "us", "eu", "conmebol", "fifa", "ar", "cl", "co", "uy", "py", "mx", "ec", "pe", "sa", "jp", "gb-sct", "tr", "be", "gr", "at", "ca", "bo", "cz", "dk", "hu", "lu", "pl", "ch", "ma", "ng", "gh", "sn", "nz"] as const satisfies readonly FlagCode[];
// Every FlagCode is listed above (a code added to the type but not here fails to compile).
const _allListed: readonly FlagCode[] extends readonly (typeof FLAG_CODES)[number][] ? true : never = true;
void _allListed;

// Inline SVG flags (3:2). Emoji flags render inconsistently (e.g. as letters on
// Windows), and inline SVG needs no network request. Also used in OG images.

/** A flag's shapes, on a 30×20 canvas. */
export function shapes(code: FlagCode) {
  switch (code) {
    case "ng":
      return <><rect width="30" height="20" fill="#008751" /><rect x="10" width="10" height="20" fill="white" /></>;
    case "ma":
      return <><rect width="30" height="20" fill="#c1272d" /><path d="M15 4l3.53 10.85-9.24-6.7h11.42l-9.24 6.7Z" fill="none" stroke="#006233" /></>;
    case "sn":
    case "gh":
      return <>
        <rect width="30" height="20" fill="#fcd116" />
        {code === "sn" ? <><rect width="10" height="20" fill="#00853f" /><rect x="20" width="10" height="20" fill="#e31b23" /></>
          : <><rect width="30" height="6.67" fill="#ce1126" /><rect y="13.33" width="30" height="6.67" fill="#006b3f" /></>}
        <path d="M15 6.5l.8 2.5h2.7l-2.2 1.6.8 2.6-2.1-1.6-2.1 1.6.8-2.6L11.5 9h2.7Z" fill={code === "sn" ? "#00853f" : "#000"} />
      </>;
    case "nz":
      return <>
        <rect width="30" height="20" fill="#00247d" />
        <path d="M0 0l15 10M0 10L15 0M7.5 0v10M0 5h15" stroke="white" strokeWidth="2" />
        <path d="M7.5 0v10M0 5h15" stroke="#cc142b" strokeWidth="1.3" />
        {[[22,4],[18,9],[26,8],[22,15]].map(([x,y]) => <path key={y} transform={`translate(${x} ${y})`} d="M0-1.7l.4 1.2h1.3L.65.3l.4 1.2L0 .75l-1.05.75.4-1.2-1.05-.8h1.3Z" stroke="white" strokeWidth=".3" fill="#cc142b" />)}
      </>;
    case "ca":
      return (
        <>
          <rect width="30" height="20" fill="#fff" />
          <path fill="#e00" d="M0 0h7v20H0zM23 0h7v20h-7zM15 2l1.5 3 1.5-1-1 5 2-2 .4 1.3 2.6-.5-1 2.5 1 .5-4 3 .5 1.5-3.2-.5.2 3.2h-1l.2-3.2-3.2.5.5-1.5-4-3 1-.5-1-2.5 2.6.5L11 7l2 2-1-5 1.5 1z" />
        </>
      );
    case "bo":
    case "hu":
    case "lu":
      return (
        <>
          <rect width="30" height="20" fill="#ce2034" />
          <rect y="6.67" width="30" height="6.67" fill={code === "bo" ? "#f9e300" : "#fff"} />
          <rect y="13.34" width="30" height="6.66" fill={code === "lu" ? "#00a3e0" : "#35734d"} />
        </>
      );
    case "cz":
    case "pl":
      return (
        <>
          <rect width="30" height="20" fill="#fff" />
          <rect y="10" width="30" height="10" fill="#dc143c" />
          {code === "cz" && <path d="M0 0l15 10L0 20z" fill="#11457e" />}
        </>
      );
    case "ch":
    case "dk":
      return (
        <>
          <rect width="30" height="20" fill={code === "ch" ? "#f00" : "#c60c30"} />
          <path fill="#fff" d={code === "ch" ? "M13 3h4v5h5v4h-5v5h-4v-5H8V8h5z" : "M9 0h3v8.5h18v3H12V20H9v-8.5H0v-3h9z"} />
        </>
      );
    case "gb-eng":
      return (
        <>
          <rect width="30" height="20" fill="#ffffff" />
          <rect x="13" width="4" height="20" fill="#ce1124" />
          <rect y="8" width="30" height="4" fill="#ce1124" />
        </>
      );
    case "es":
      return (
        <>
          <rect width="30" height="20" fill="#aa151b" />
          <rect y="5" width="30" height="10" fill="#f1bf00" />
        </>
      );
    case "de":
      return (
        <>
          <rect width="30" height="6.67" fill="#000000" />
          <rect y="6.67" width="30" height="6.67" fill="#dd0000" />
          <rect y="13.33" width="30" height="6.67" fill="#ffce00" />
        </>
      );
    case "it":
      return (
        <>
          <rect width="10" height="20" fill="#009246" />
          <rect x="10" width="10" height="20" fill="#ffffff" />
          <rect x="20" width="10" height="20" fill="#ce2b37" />
        </>
      );
    case "fr":
      return (
        <>
          <rect width="10" height="20" fill="#0055a4" />
          <rect x="10" width="10" height="20" fill="#ffffff" />
          <rect x="20" width="10" height="20" fill="#ef4135" />
        </>
      );
    case "pt":
      return (
        <>
          <rect width="30" height="20" fill="#da291c" />
          <rect width="12" height="20" fill="#046a38" />
          <circle cx="12" cy="10" r="3.6" fill="#ffe900" />
          <circle cx="12" cy="10" r="2.2" fill="#da291c" />
        </>
      );
    case "eu":
      // Europe (UEFA competitions): a ring of twelve gold stars, drawn as dots.
      return (
        <>
          <rect width="30" height="20" fill="#003399" />
          <circle cx="15.00" cy="4.00" r="0.9" fill="#ffcc00" />
          <circle cx="18.00" cy="4.80" r="0.9" fill="#ffcc00" />
          <circle cx="20.20" cy="7.00" r="0.9" fill="#ffcc00" />
          <circle cx="21.00" cy="10.00" r="0.9" fill="#ffcc00" />
          <circle cx="20.20" cy="13.00" r="0.9" fill="#ffcc00" />
          <circle cx="18.00" cy="15.20" r="0.9" fill="#ffcc00" />
          <circle cx="15.00" cy="16.00" r="0.9" fill="#ffcc00" />
          <circle cx="12.00" cy="15.20" r="0.9" fill="#ffcc00" />
          <circle cx="9.80" cy="13.00" r="0.9" fill="#ffcc00" />
          <circle cx="9.00" cy="10.00" r="0.9" fill="#ffcc00" />
          <circle cx="9.80" cy="7.00" r="0.9" fill="#ffcc00" />
          <circle cx="12.00" cy="4.80" r="0.9" fill="#ffcc00" />
        </>
      );
    case "conmebol":
      // South America (CONMEBOL competitions): a gold star on navy.
      return (
        <>
          <rect width="30" height="20" fill="#0b2a5b" />
          <polygon points="15.00,5.00 16.23,8.30 19.76,8.45 17.00,10.65 17.94,14.05 15.00,12.10 12.06,14.05 13.00,10.65 10.24,8.45 13.77,8.30" fill="#f2b705" />
        </>
      );
    case "fifa":
      // FIFA's club competitions: a plain globe on blue (a generic mark, not FIFA's logo).
      return (
        <>
          <rect width="30" height="20" fill="#0a5bb5" />
          <circle cx="15" cy="10" r="6" fill="none" stroke="#ffffff" strokeWidth="1" />
          <ellipse cx="15" cy="10" rx="2.6" ry="6" fill="none" stroke="#ffffff" strokeWidth="0.8" />
          <line x1="9" y1="10" x2="21" y2="10" stroke="#ffffff" strokeWidth="0.8" />
          <line x1="10.2" y1="6.5" x2="19.8" y2="6.5" stroke="#ffffff" strokeWidth="0.6" />
          <line x1="10.2" y1="13.5" x2="19.8" y2="13.5" stroke="#ffffff" strokeWidth="0.6" />
        </>
      );
    case "ar":
      return (
        <>
          <rect width="30" height="20" fill="#74acdf" />
          <rect y="6.67" width="30" height="6.67" fill="#ffffff" />
          <circle cx="15" cy="10" r="2" fill="#f6b40e" />
        </>
      );
    case "cl":
      return (
        <>
          <rect width="30" height="20" fill="#ffffff" />
          <rect y="10" width="30" height="10" fill="#d52b1e" />
          <rect width="10" height="10" fill="#0039a6" />
          <polygon points="5.00,2.00 5.71,4.03 7.85,4.07 6.14,5.37 6.76,7.43 5.00,6.20 3.24,7.43 3.86,5.37 2.15,4.07 4.29,4.03" fill="#ffffff" />
        </>
      );
    case "co":
      return (
        <>
          <rect width="30" height="20" fill="#ce1126" />
          <rect width="30" height="15" fill="#003893" />
          <rect width="30" height="10" fill="#fcd116" />
        </>
      );
    case "uy":
      // Simplified: nine stripes and the Sun of May as a gold disc.
      return (
        <>
          <rect width="30" height="20" fill="#ffffff" />
          <rect y="2.22" width="30" height="2.22" fill="#0038a8" />
          <rect y="6.66" width="30" height="2.22" fill="#0038a8" />
          <rect y="11.10" width="30" height="2.22" fill="#0038a8" />
          <rect y="15.54" width="30" height="2.22" fill="#0038a8" />
          <rect width="11" height="11.1" fill="#ffffff" />
          <circle cx="5.5" cy="5.55" r="3" fill="#fcd116" />
        </>
      );
    case "py":
      return (
        <>
          <rect width="30" height="20" fill="#ffffff" />
          <rect width="30" height="6.67" fill="#d52b1e" />
          <rect y="13.33" width="30" height="6.67" fill="#0038a8" />
          <circle cx="15" cy="10" r="2.3" fill="none" stroke="#0038a8" strokeWidth="0.6" />
        </>
      );
    case "mx":
      // Simplified: the coat of arms as a brown disc.
      return (
        <>
          <rect width="10" height="20" fill="#006847" />
          <rect x="10" width="10" height="20" fill="#ffffff" />
          <rect x="20" width="10" height="20" fill="#ce1126" />
          <circle cx="15" cy="10" r="2.6" fill="#8c5a2b" />
        </>
      );
    case "ec":
      // Simplified: the coat of arms as a small disc.
      return (
        <>
          <rect width="30" height="20" fill="#ffd100" />
          <rect y="10" width="30" height="5" fill="#0072ce" />
          <rect y="15" width="30" height="5" fill="#ef3340" />
          <circle cx="15" cy="10" r="2.4" fill="#5b8c3a" stroke="#0072ce" strokeWidth="0.5" />
        </>
      );
    case "pe":
      return (
        <>
          <rect width="30" height="20" fill="#d91023" />
          <rect x="10" width="10" height="20" fill="#ffffff" />
        </>
      );
    case "sa":
      // Simplified: the inscription can't be read at icon size; the sword as a white bar.
      return (
        <>
          <rect width="30" height="20" fill="#006c35" />
          <rect x="8" y="13" width="14" height="1.3" rx="0.6" fill="#ffffff" />
          <rect x="9" y="7" width="12" height="2.2" rx="1" fill="#ffffff" opacity="0.85" />
        </>
      );
    case "gb-sct":
      return (
        <>
          <rect width="30" height="20" fill="#0065bd" />
          <path d="M0 0L30 20M30 0L0 20" stroke="#ffffff" strokeWidth="3.2" />
        </>
      );
    case "gr":
      return (
        <>
          <rect width="30" height="20" fill="#ffffff" />
          <rect y="0.000" width="30" height="2.222" fill="#0d5eaf" />
          <rect y="4.444" width="30" height="2.222" fill="#0d5eaf" />
          <rect y="8.889" width="30" height="2.222" fill="#0d5eaf" />
          <rect y="13.333" width="30" height="2.222" fill="#0d5eaf" />
          <rect y="17.778" width="30" height="2.222" fill="#0d5eaf" />
          <rect width="11.111" height="11.111" fill="#0d5eaf" />
          <rect x="4.444" width="2.222" height="11.111" fill="#ffffff" />
          <rect y="4.444" width="11.111" height="2.222" fill="#ffffff" />
        </>
      );
    case "jp":
      return (
        <>
          <rect width="30" height="20" fill="#ffffff" />
          <circle cx="15" cy="10" r="6" fill="#bc002d" />
        </>
      );
    case "at":
      return (
        <>
          <rect width="30" height="20" fill="#c8102e" />
          <rect y="6.667" width="30" height="6.667" fill="#ffffff" />
        </>
      );
    case "be":
      return (
        <>
          <rect width="10" height="20" fill="#000000" />
          <rect x="10" width="10" height="20" fill="#fdda24" />
          <rect x="20" width="10" height="20" fill="#ef3340" />
        </>
      );
    case "tr":
      return (
        <>
          <rect width="30" height="20" fill="#e30a17" />
          <circle cx="11" cy="10" r="5" fill="#ffffff" />
          <circle cx="12.25" cy="10" r="4" fill="#e30a17" />
          <polygon points="15.10,10.00 16.57,9.47 16.62,7.91 17.58,9.14 19.08,8.71 18.20,10.00 19.08,11.29 17.58,10.86 16.62,12.09 16.57,10.53" fill="#ffffff" />
        </>
      );
    case "us":
      // Simplified: 13 stripes and a plain canton (stars are unreadable at icon size).
      return (
        <>
          <rect width="30" height="20" fill="#ffffff" />
          <rect y="0.0" width="30" height="1.538" fill="#b22234" />
          <rect y="3.077" width="30" height="1.538" fill="#b22234" />
          <rect y="6.154" width="30" height="1.538" fill="#b22234" />
          <rect y="9.231" width="30" height="1.538" fill="#b22234" />
          <rect y="12.308" width="30" height="1.538" fill="#b22234" />
          <rect y="15.385" width="30" height="1.538" fill="#b22234" />
          <rect y="18.462" width="30" height="1.538" fill="#b22234" />
          <rect width="12" height="10.77" fill="#3c3b6e" />
        </>
      );
    case "nl":
      return (
        <>
          <rect width="30" height="6.67" fill="#ae1c28" />
          <rect y="6.67" width="30" height="6.67" fill="#ffffff" />
          <rect y="13.33" width="30" height="6.67" fill="#21468b" />
        </>
      );
    case "br":
      return (
        <>
          <rect width="30" height="20" fill="#009c3b" />
          <polygon points="3,10 15,2.2 27,10 15,17.8" fill="#ffdf00" />
          <circle cx="15" cy="10" r="4.6" fill="#002776" />
          <path d="M10.6 9.1 Q15 7.9 19.5 10.6" stroke="#ffffff" strokeWidth="0.9" fill="none" />
        </>
      );
  }
}

export function Flag({ code, width = 24, className }: { code: FlagCode; width?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 30 20"
      width={width}
      height={(width * 2) / 3}
      aria-hidden="true"
      focusable="false"
      className={className}
      style={{ borderRadius: width / 10, boxShadow: "0 0 0 1px rgb(0 0 0 / 0.08)", flexShrink: 0 }}
    >
      {shapes(code)}
    </svg>
  );
}
