import serieC from "../data/registry/serieC.json" with { type: "json" };
import ids from "../data/registry/badges.json" with { type: "json" };

// Keep the browser allowlist small. Never put the full club registry in a client bundle.
const available = new Set(ids);
const serieCIds: Readonly<Record<string, number>> = serieC;
const paths = [
  /^(\d+)$/,
  /^\/badges\/v\d+\/(?:64|160)\/(\d+)\.webp$/,
  /^\/crests\/(?:cutout\/|primera-b\/)?(\d+)\.png$/,
  /^https:\/\/a\.espncdn\.com\/(?:combiner\/i\?img=\/)?i\/teamlogos\/soccer\/500\/(\d+)\.png(?:[?&].*)?$/,
];

/** Read older saves, frozen seasons and compact indexes without requesting their original URLs. */
export function badgeId(src?: string | null): number | undefined {
  if (!src || typeof src !== "string") return;
  // In the CBF namespace 20043 is Maranhão. In the main catalogue it is Volos.
  const cbf = /^\/crests\/serie-c\/(\d+)\.png$/.exec(src);
  if (cbf) {
    const id = serieCIds[cbf[1]!];
    return id && available.has(id) ? id : undefined;
  }
  for (const pattern of paths) {
    const match = pattern.exec(src);
    if (match) {
      const id = Number(match[1]);
      return available.has(id) ? id : undefined;
    }
  }
}

export function localCrest(src?: string | null, size = 20): string | undefined {
  const id = badgeId(src);
  // Sport Recife uses the three-star crest from https://sportrecife.com.br/wp-content/uploads/2024/05/sport-clube-recife.svg
  const version = id === 7635 ? "v2" : "v1";
  return id ? `/badges/${version}/${size > 32 ? 160 : 64}/${id}.webp` : undefined;
}
