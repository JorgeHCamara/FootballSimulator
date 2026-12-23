import archives from "../data/registry/archives.json" with { type: "json" };
import { isStoredKey } from "./seasonFiles.ts";

/** Older football-data.org seasons used a separate numeric key and raw IDs. */
export function hasCanonicalIds(data: { provider?: string; seasonKey?: string }) {
  // ESPN-only leagues retain CODE:year[:tournament] even with stored facts.
  if (data.provider === "first-party" && data.seasonKey) {
    const key = data.seasonKey.split(":").slice(0, 2).join(":");
    if (isStoredKey(key) || Object.hasOwn(archives, key)) return true;
  }
  return data.provider === "espn" ||
    ((data.provider === "football-data" || data.provider === "first-party") && /^[A-Z0-9]+:espn:\d{4}$/.test(data.seasonKey ?? ""));
}
