import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ownCrestOrigins } from "./cardCache.ts";
import { countCrest as count, timedCrest as timed } from "./cardCrestStats.ts";

/*
 * The crests a share card draws, as data URIs (issue #284).
 *
 * A crest is ESPN's (most clubs) or one of the site's own (public/crests: Série
 * C and D, Primera B, cut-outs, saved fallbacks). ESPN's are fetched through
 * Next's data cache, kept a week. The site's own are read from disk where the
 * function has them (a local server, the tests) and otherwise fetched from the
 * site's static files, kept a week the same way: all 317 of them (11 MB) went
 * into each card function before (src/config/fileTracing.ts), and Vercel bills
 * a function's size, so they stay out.
 *
 * What changed with #284: a crest drawn once is kept in this server instance's
 * memory (CrestMemo, 16 MB at most, a day at most), and a crest already
 * being loaded is shared instead of loaded twice. The movers card asks for the
 * same 10 to 20 crests in each language and round, a club's card for the same
 * crest in three languages: an instance that drew them once doesn't go back to
 * the data cache or the network for them. A crest that can't be drawn isn't
 * kept: the next card tries again, as before, and draws the club's initials
 * meanwhile (kept only briefly at the CDN, see crestsDrawn in cardCache.ts).
 * The bytes are the same, so the cards are too.
 */

/**
 * Crests drawn in this server instance, by address: at most `maxBytes` of data
 * URIs (the oldest used go first) and each for `keepMs` at most. ESPN's crests
 * are 500 px PNGs, about 100 KB each as a data URI: 16 MB keeps about 160 of
 * them, a few leagues' worth, a small part of a function's memory.
 */
export class CrestMemo {
  private readonly kept = new Map<string, { uri: string; at: number }>();
  /** Crests being loaded now, shared by the cards that ask for them meanwhile. */
  readonly loading = new Map<string, Promise<string | undefined>>();
  private bytes = 0;
  private readonly maxBytes: number;
  private readonly keepMs: number;

  constructor(maxBytes = 16_000_000, keepMs = 86_400_000) {
    this.maxBytes = maxBytes;
    this.keepMs = keepMs;
  }

  get(url: string, now = Date.now()): string | undefined {
    const entry = this.kept.get(url);
    if (!entry) return undefined;
    this.kept.delete(url);
    if (now - entry.at > this.keepMs) {
      this.bytes -= entry.uri.length;
      return undefined;
    }
    // Most recently used last.
    this.kept.set(url, entry);
    return entry.uri;
  }

  set(url: string, uri: string, now = Date.now()): void {
    if (uri.length > this.maxBytes) return;
    const old = this.kept.get(url);
    if (old) {
      this.kept.delete(url);
      this.bytes -= old.uri.length;
    }
    this.kept.set(url, { uri, at: now });
    this.bytes += uri.length;
    for (const [key, entry] of this.kept) {
      if (this.bytes <= this.maxBytes) break;
      this.kept.delete(key);
      this.bytes -= entry.uri.length;
    }
  }

  get size(): number {
    return this.kept.size;
  }

  get keptBytes(): number {
    return this.bytes;
  }
}

const memo = new CrestMemo();

/** The site's own crests (Série C's, a cut-out, a saved fallback): files under public/crests. */
const OWN_CREST = /^\/crests\/(?:[a-z-]+\/)?\d+\.png$/;

export interface CrestOptions {
  env?: Record<string, string | undefined>;
  /** This instance's memory by default (a test gives its own). */
  memo?: CrestMemo;
  /** Where public/ is (the deployment's folder by default). */
  root?: string;
}

/**
 * One of the site's own crests: from disk where the function has it, else
 * from the site's static files (kept a week in the data cache).
 */
async function ownCrest(path: string, env: Record<string, string | undefined>, root: string): Promise<Buffer | undefined> {
  if (env.FOOTSIMU_CRESTS_FROM_DISK !== "0") {
    try {
      const bytes = await readFile(join(root, "public", path));
      count("disk");
      return bytes;
    } catch {
      // Not in this function's files: over HTTP.
    }
  }
  for (const origin of ownCrestOrigins(env)) {
    try {
      count("net");
      const res = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(2500), next: { revalidate: 604800 } });
      if (res.ok && res.headers.get("content-type")?.startsWith("image/png")) return Buffer.from(await res.arrayBuffer());
    } catch {
      // The next address.
    }
  }
  return undefined;
}

/** Loads a crest (no memory): the data URI, or undefined when it can't be had quickly or isn't a PNG or JPEG. */
async function loadCrest(url: string, env: Record<string, string | undefined>, root: string): Promise<string | undefined> {
  try {
    let type: string;
    let bytes: Buffer;
    if (OWN_CREST.test(url)) {
      const own = await ownCrest(url, env, root);
      if (!own) return undefined;
      type = "image/png";
      bytes = own;
    } else {
      count("net");
      const res = await fetch(url, { signal: AbortSignal.timeout(2500), next: { revalidate: 604800 } });
      type = res.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
      if (!res.ok || !["image/png", "image/jpeg"].includes(type)) return undefined;
      bytes = Buffer.from(await res.arrayBuffer());
    }
    // Only what it says it is: a PNG or JPEG by its first bytes (a broken image would break the card).
    const png = bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
    if (bytes.length > 400_000 || !(type === "image/png" ? png : jpeg)) return undefined;
    return `data:${type};base64,${bytes.toString("base64")}`;
  } catch {
    return undefined;
  }
}

/**
 * A crest as a data URI for a card (PNG or JPEG only), or undefined when it
 * can't be fetched quickly: the card then shows the club's initials. Never throws.
 */
export async function crestDataUri(url: string | undefined, { env = process.env, memo: kept = memo, root = process.cwd() }: CrestOptions = {}): Promise<string | undefined> {
  if (!url) return undefined;
  const remembered = kept.get(url);
  if (remembered) {
    count("mem");
    return remembered;
  }
  const running = kept.loading.get(url);
  if (running) {
    count("mem");
    return timed(() => running);
  }
  const load = timed(async () => {
    const uri = await loadCrest(url, env, root);
    if (uri) kept.set(url, uri);
    return uri;
  });
  kept.loading.set(url, load);
  try {
    return await load;
  } finally {
    kept.loading.delete(url);
  }
}
