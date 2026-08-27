/**
 * @fileoverview Deterministic pseudorandom generator for reproducible question sampling and option shuffling.
 */

export interface Rng {
  next(): number;
}

export function seedFromString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
  }
  return h;
}

export function createRng(seed: number): Rng {
  let s = (seed >>> 0) || 1;
  return {
    next(): number {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

export function sample<T>(array: readonly T[], count: number, rng: Rng): T[] {
  const pool = array.slice();
  const result: T[] = [];
  const k = Math.min(count, pool.length);
  for (let i = 0; i < k; i++) {
    const idx = Math.floor(rng.next() * (pool.length - i)) + i;
    const temp = pool[i];
    pool[i] = pool[idx];
    pool[idx] = temp;
    result.push(pool[i]);
  }
  return result;
}

export function shuffle<T>(array: readonly T[], rng: Rng): T[] {
  return sample(array, array.length, rng);
}
