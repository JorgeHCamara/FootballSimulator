import { useId } from "react";

/** Metal trophies shared by the season recap and retirement cabinet. */
export function Honour({ kind }: { kind: string }) {
  const id = useId();
  const metal = (name: string) => `url(#${id}-${name})`;
  const gold = metal("gold"), silver = metal("silver");
  const league = kind === "league" || kind === "PL";
  const tall = kind === "Champions League";
  const finish = league && kind !== "PL" ? gold : silver;
  return (
    <svg aria-hidden="true" viewBox="0 0 64 72" width="52" height="58">
      <defs>
        {[
          ["gold", "#925014", "#ffcb49", "#fff8bf", "#cb780e", "#ffdf76"],
          ["silver", "#62768e", "#c4d6e5", "#ffffff", "#778da7", "#edf7ff"],
        ].map(([name, ...colors]) => (
          <linearGradient key={name} id={id + "-" + name} x2="100%" y2="18%">
            {colors.map((color, i) => <stop key={i} offset={[0, .18, .34, .75, 1][i]} stopColor={color} />)}
          </linearGradient>
        ))}
      </defs>
      {kind === "world" ? (
        <g fill={gold}>
          <circle cx="32" cy="16" r="14" />
          <path d="M19 20Q32 29 45 20Q36 43 42 56H22Q28 43 19 20Z" />
          <path d="M20 55H44L47 67H17Z" />
          <path d="M20 60H44M19 64H45" stroke="#007c57" strokeWidth="2" />
          <path d="M20 15L26 7L32 10L29 15L34 18L30 26L26 18ZM37 5L44 13L39 19L35 14Z" fill="#925014" opacity=".65" />
        </g>
      ) : kind === "scorer" ? (
        <g transform="rotate(-12 32 36)" fill="none" stroke="#ffce78">
          <circle cx="32" cy="36" r="25" strokeWidth="4" strokeDasharray="2 1" />
          <circle cx="32" cy="36" r="21" />
          <path d="M21 23H43M21 49H43" strokeWidth="2" />
          <text x="32" y="44" textAnchor="middle" fill="#ffce78" stroke="none" fontWeight="900" fontSize="21">#1</text>
        </g>
      ) : kind === "DFB-Pokal" ? (
        <g fill={gold} stroke="#94530c" strokeWidth=".7">
          <path d="M12 9Q32 5 52 9L46 31Q44 38 37 41L39 51L49 61V67H15V61L25 51L27 41Q20 38 18 31Z" />
          <ellipse cx="32" cy="9" rx="20" ry="3" fill="#915518" stroke="#ffe497" strokeWidth="2" />
          <path d="M14 15Q32 19 50 15L49 20Q32 24 15 20ZM18 30Q32 34 46 30L44 35Q32 39 20 35Z" />
          <path d="M25 42H39V46H25ZM23 50H41V53H23ZM15 61H49V64H15Z" />
          <circle cx="32" cy="27" r="4.6" fill="#076754" stroke="#fff0a2" strokeWidth="1.5" />
          {[21, 43].map(x => <circle key={x} cx={x} cy="26" r="2.4" fill="#106b51" stroke="#ffe897" />)}
          {[22, 32, 42].map(x => <circle key={x} cx={x} cy="58" r="1.7" fill="#136655" />)}
        </g>
      ) : kind === "BL1" ? (
        <g fill={silver} stroke="#677d91">
          <circle cx="32" cy="36" r="30" />
          <circle cx="32" cy="36" r="26" strokeDasharray="1 2" strokeWidth="3" />
          <circle cx="32" cy="36" r="16" />
          <circle cx="32" cy="36" r="10" fill="#244b51" stroke={silver} strokeWidth="5" />
          {Array.from({ length: 10 }, (_, i) => <circle key={i} transform={`rotate(${36*i} 32 36)`} cx="32" cy="15" r="2.5" fill="#19645e" />)}
        </g>
      ) : (
        <>
          <path d="M15 67L18 56H46L49 67Z" fill="#081321" stroke={silver} />
          <path d="M22 59H42V64H22Z" fill={gold} />
          {kind === "ballon" ? (
            <g fill={gold} stroke="#995710">
              <path d="M13 56L21 43L40 40L51 56Z" />
              <circle cx="32" cy="27" r="24" />
              <path d="M32 15L43 23L39 36H25L21 23Z" fill="#b5721099" />
              <path d="M32 15V8L21 6M32 8L43 6M43 23L51 20L50 12M51 20L56 28M21 23L13 20L14 12M13 20L8 28M25 36L20 43L13 41M20 43L29 51M39 36L44 43L51 41M44 43L35 51" fill="none" />
            </g>
          ) : kind === "fifa" || kind === "Libertadores" ? (
            <g fill={silver}>
              <path d="M16 56Q36 38 16 16Q32 33 48 16Q26 42 48 56Z" />
              <circle cx="32" cy="14" r="11" fill={kind === "fifa" ? silver : gold} />
              <path d="M20 54L42 28L32 53Z" fill={gold} />
            </g>
          ) : kind === "Europa League" || kind === "Conference League" ? (
            <g fill={silver}>
              <path d="M13 6H51L37 47L44 56H20L27 47Z" />
              <path d="M18 6L32 47L29 6M34 6L32 47L46 6" fill="#25374c66" />
              <path d="M16 14H48" stroke={kind === "Europa League" ? "#ff9544" : "#62edb1"} strokeWidth="4" />
            </g>
          ) : (
            <g fill={finish}>
              <path d={tall ? "M17 24C0 -21 -6 32 23 39M47 24C64 -21 70 32 41 39" : "M18 20C-6 10 5 38 25 39M46 20C70 10 59 38 39 39"} fill="none" stroke={finish} strokeWidth="4" />
              <path d="M13 14H51C45 25 55 34 36 44Q34 50 46 55V57H18V55Q30 50 28 44C9 34 19 25 13 14Z" />
              <path d="M13 15H51M26 45H38" stroke={gold} strokeWidth="3" />
              {kind === "PL" ? <path d="M14 12L12 2L23 9L32 1L41 9L52 2L50 12Z" fill={gold} />
                : !league && !tall && <path d="M14 12Q32 -3 50 12ZM29 6V2H35V6Z" />}
              <path d="M21 20Q19 35 29 39Q23 33 25 20Z" fill="#fff9" />
            </g>
          )}
        </>
      )}
    </svg>
  );
}
