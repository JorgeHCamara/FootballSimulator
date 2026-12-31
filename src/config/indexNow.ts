/**
 * IndexNow (Bing, Copilot, ChatGPT Search, Yandex, Seznam, Naver): changed addresses are sent by GitHub Actions
 * (`.github/workflows/indexnow.yml`, the refresh jobs, `scripts/indexnow.ts`, `scripts/indexnow-ping.ts`), never by
 * the site at run time. The key isn't a secret: it's served at `/{key}.txt` (`public/`) so the engines can check the
 * site is ours. To rotate it, see docs/INDEXNOW.md.
 *
 * `INDEXNOW_KEY` in the environment overrides the static key when it is a 32-character lowercase hex string; the
 * matching `public/{key}.txt` must be deployed with it.
 */
export const INDEXNOW_KEY = "ec08214174f36d08f4f4f06c5ec0bfa5";

/** The site's host, as IndexNow wants it. */
export const INDEXNOW_HOST = "footsimu.com";

/** Production origin. IndexNow is only told about this host. */
export const INDEXNOW_ORIGIN = `https://${INDEXNOW_HOST}`;

/** IndexNow's shared endpoint (it passes the URLs on to every engine taking part). */
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

/** The most URLs one request may carry. */
export const INDEXNOW_BATCH = 10_000;

/** How long a ping may wait on IndexNow before it is abandoned. */
export const INDEXNOW_TIMEOUT_MS = 5_000;

const KEY_PATTERN = /^[a-f0-9]{32}$/;

/** The key to send: `INDEXNOW_KEY` when it is a 32-character lowercase hex string, otherwise the static key. */
export function indexNowKey(override: string | undefined = process.env.INDEXNOW_KEY): string {
  const value = override?.trim();
  return value && KEY_PATTERN.test(value) ? value : INDEXNOW_KEY;
}

/** Where the key file is served for `key` (the static key by default). */
export function indexNowKeyLocation(key: string = indexNowKey()): string {
  return `${INDEXNOW_ORIGIN}/${key}.txt`;
}

/** Where the static key file is served. Kept for the existing sitemap job and its tests. */
export const INDEXNOW_KEY_LOCATION = indexNowKeyLocation(INDEXNOW_KEY);
