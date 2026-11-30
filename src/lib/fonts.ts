import { Inter, Inter_Tight } from "next/font/google";

/*
 * The site's two typefaces, self-hosted by next/font (downloaded at build time:
 * no request to Google from a visitor's browser): Inter for the text, Inter
 * Tight (700 and 800 only) for the headings. Each sets a CSS variable that
 * globals.css's theme reads (--font-sans, --font-display); the layout puts both
 * on <html>. Latin and Latin Extended: Portuguese and Spanish accents, and
 * club names from the rest of Europe.
 */
export const inter = Inter({ subsets: ["latin", "latin-ext"], display: "swap", variable: "--font-inter" });

export const interTight = Inter_Tight({ subsets: ["latin", "latin-ext"], weight: ["700", "800"], display: "swap", variable: "--font-inter-tight" });

/** The class names that define both variables. */
export const fontVariables = `${inter.variable} ${interTight.variable}`;
