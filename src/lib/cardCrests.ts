import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { badgeId } from "./crestImage.ts";
import { countCrest as count, timedCrest as timed } from "./cardCrestStats.ts";

/** Bounded per-instance cache shared by concurrent card renders. */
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

export interface CrestOptions {
  memo?: CrestMemo;
  root?: string;
}

// next/og needs PNG. The offline export provides just this size for card functions.
async function loadCrest(id: number, root: string): Promise<string | undefined> {
  try {
    const bytes = await readFile(join(root, "src/assets/card-badges", id + ".png"));
    count("disk");
    if (bytes.length > 400_000 || bytes.readUInt32BE(0) !== 0x89504e47) return undefined;
    return `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    return undefined;
  }
}

export async function crestDataUri(src: string | undefined, { memo: kept = memo, root = process.cwd() }: CrestOptions = {}): Promise<string | undefined> {
  const id = badgeId(src);
  if (!id) return undefined;
  const url = String(id);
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
    const uri = await loadCrest(id, root);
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
