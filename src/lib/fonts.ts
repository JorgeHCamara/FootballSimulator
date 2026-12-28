import localFont from "next/font/local";

// Self-host both Latin faces. Extended Latin loads on demand for club and player names.
const inter = localFont({
  src: "../assets/type/inter-latin-wght-normal.woff2",
  weight: "100 900", display: "swap", variable: "--font-inter", adjustFontFallback: false,
});
const sport = localFont({
  src: "../assets/type/barlow-condensed-latin-800-normal.woff2",
  weight: "800", display: "swap", variable: "--font-barlow", adjustFontFallback: false,
});

export const fontVariables = `${inter.variable} ${sport.variable}`;
