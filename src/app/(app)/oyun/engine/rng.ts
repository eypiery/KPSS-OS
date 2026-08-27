/**
 * Tohumlu (deterministik) rastgelelik.
 *
 * NEDEN `Math.random()` DEĞİL: bir tur, sunucunun ürettiği `runId`den
 * TAMAMEN yeniden kurulabilmelidir. Bugün kalıcı skor yok; ama kalıcı skor
 * (lider tablosu/XP) geldiğinde sunucu, istemcinin gönderdiği puana
 * güvenmek yerine `runId` → aynı 10 soru → aynı doğru şıklar zincirini
 * yeniden üretip puanı KENDİSİ hesaplayabilmelidir. Deterministik tohum,
 * bugünden kurulan güven sınırıdır (bkz. `actions.ts`).
 *
 * Algoritma: mulberry32 — 32-bit, bağımlılıksız, hızlı, iyi dağılımlı.
 */

/** Bir metni 32-bit tohuma indirger (FNV-1a). */
export function seedFromString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export type Rng = () => number;

/** [0, 1) aralığında deterministik üreteç döndürür. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates — girdiyi DEĞİŞTİRMEZ, yeni dizi döndürür. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** İlk `count` öğeyi karıştırılmış hâlden alır (count > uzunluk ise tümü). */
export function sample<T>(items: readonly T[], count: number, rng: Rng): T[] {
  return shuffle(items, rng).slice(0, Math.max(0, count));
}
