/** Older football-data.org seasons used a separate numeric key and raw IDs. */
export function hasCanonicalIds(data: { provider?: string; seasonKey?: string }) {
  return data.provider === "espn" ||
    ((data.provider === "football-data" || data.provider === "first-party") && /^[A-Z0-9]+:espn:\d{4}$/.test(data.seasonKey ?? ""));
}
