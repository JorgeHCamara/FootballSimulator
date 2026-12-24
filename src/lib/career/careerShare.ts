/** Client-side Career Card share helpers. No server image generation. */

export const CAREER_CARD_SIZE = { width: 1200, height: 630 } as const;
export const CAREER_CARD_FILENAME = "footsimu-career.png";
export const CAREER_SHARE_HOST = "footsimu.com";
export const CAREER_SHARE_HANDLE = "@FootSimu";

const LOCALES = new Set(["en", "pt", "es"]);

export function careerShareLocale(locale: string) {
  return LOCALES.has(locale) ? locale : "en";
}

/** Path of the Career page, e.g. "/en/career". */
export function careerSharePath(locale: string) {
  return `/${careerShareLocale(locale)}/career`;
}

/** Display URL printed on the card and in share text: footsimu.com/en/career. */
export function careerShareDisplayUrl(locale: string) {
  return `${CAREER_SHARE_HOST}${careerSharePath(locale)}`;
}

/** Absolute URL used by the Web Share API and the X intent. */
export function careerShareAbsoluteUrl(locale: string, origin = `https://${CAREER_SHARE_HOST}`) {
  return `${origin.replace(/\/$/, "")}${careerSharePath(locale)}`;
}

export function careerShareCopyText(text: string, locale: string) {
  const url = careerShareDisplayUrl(locale);
  return text.includes(url) ? text : `${text} ${url}`.trim();
}

export function careerShareXHref(text: string, locale: string) {
  const url = careerShareAbsoluteUrl(locale);
  return `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
}
