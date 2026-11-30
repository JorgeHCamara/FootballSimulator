import { Inter, Inter_Tight } from "next/font/google";

/*
 * The site's two typefaces, self-hosted by next/font (downloaded at build time:
 * no request to Google from a visitor's browser): Inter for the text, Inter
 * Tight (700 and 800 only) for the headings. Each sets a CSS variable that
 * globals.css's theme reads (--font-sans, --font-display); the layout puts both
 * on <html>. `subsets` is what is preloaded: Latin, which has Portuguese and
 * Spanish accents. Every other subset's file is still served (its @font-face
 * with its unicode-range), so Latin Extended (club names from the rest of
 * Europe) loads when a page has those letters, instead of 170 KB more
 * preloaded on every page.
 */
export const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });

export const interTight = Inter_Tight({ subsets: ["latin"], weight: ["700", "800"], display: "swap", variable: "--font-inter-tight" });

/** The class names that define both variables. */
export const fontVariables = `${inter.variable} ${interTight.variable}`;
