/**
 * IndexNow (Bing, Yandex, Seznam, Naver): changed addresses are sent to search engines by a GitHub Action
 * (.github/workflows/indexnow.yml, scripts/indexnow.ts), never by the site at run time. The key isn't a secret: it's
 * served at /{key}.txt (public/) so the engines can check the site is ours. To rotate it, see docs/INDEXNOW.md.
 */
export const INDEXNOW_KEY = "ec08214174f36d08f4f4f06c5ec0bfa5";

/** The site's host, as IndexNow wants it. */
export const INDEXNOW_HOST = "footsimu.com";

/** Where the key file is served. */
export const INDEXNOW_KEY_LOCATION = `https://${INDEXNOW_HOST}/${INDEXNOW_KEY}.txt`;

/** IndexNow's shared endpoint (it passes the URLs on to every engine taking part). */
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

/** The most URLs one request may carry. */
export const INDEXNOW_BATCH = 10_000;
