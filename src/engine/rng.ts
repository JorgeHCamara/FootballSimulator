// Seeded pseudo-random number generator (mulberry32).
// A seed fully determines a simulation, which makes results reproducible in tests
// and shareable by link.

export type Rng = () => number;

/** A seeded generator whose position can be read and set back, to replay the same draws. */
export interface SeededRng extends Rng {
  state: number;
}

const increment = 0x6d2b79f5;

function draw(state: number) {
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Equivalent to createRng(seed)() without allocating a generator for each club. */
export function firstDraw(seed: number) {
  return draw(((seed >>> 0) + increment) >>> 0);
}

export function createRng(seed: number): SeededRng {
  let a = seed >>> 0;
  const next = (() => {
    a = (a + increment) >>> 0;
    return draw(a);
  }) as SeededRng;
  Object.defineProperty(next, "state", {
    get: () => a,
    set: (value: number) => {
      a = value >>> 0;
    },
  });
  return next;
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}

/** FNV-1a of the parts: a season's seed from the career's, its block's and its own index. */
export function hashSeed(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const part of parts)
    for (const ch of `${part}|`) {
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  return h >>> 0;
}
