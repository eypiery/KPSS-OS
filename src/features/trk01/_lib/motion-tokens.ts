/**
 * TRK-01 MOTION TOKEN'LARI — tek kaynak.
 *
 * Bileşenlerin içine dağılmış sihirli sayı bırakmamak için bütün süre/kademe
 * değerleri burada durur. CSS tarafı da aynı isimleri custom property olarak
 * kullanır (`--trk-dur`, `--trk-stagger`, `--trk-ease`), böylece bir sahnenin
 * karakterini değiştirmek için tek bir yerde değer değiştirmek yeterlidir.
 *
 * Not: bu dosya SADECE değer taşır, davranış içermez. Copilot yeni bir Türkçe
 * sahnesi tasarlarken buradaki hazır karakterlerden birini seçer.
 */

/** Premium, sakin, geri sekmesiz yavaşlama. Bounce/elastic bilinçli olarak yok. */
export const TRK_EASE = "cubic-bezier(0.16, 1, 0.3, 1)";

/**
 * Sahne karakterleri.
 *
 * Aynı motion primitive'leri farklı ritimle çalıştırarak bölümlere ayrı bir his
 * kazandırırız — tasarımı (renk/tipografi/yerleşim) hiç değiştirmeden.
 *
 *  reading      → hero, kapanış, özet. Sakin, az sayıda büyük hareket.
 *  forensic     → karıştırılan bilgiler ızgarası. Adım adım, delil sıralar gibi; kademe belirgin.
 *  structural   → deyim/atasözü, workbook. Simetrik ve kararlı; iki kutup aynı anda içeri girer.
 *  constellation→ (rezerve) ağ kurulumu; düğüm → bağlantı → etiket, en uzun süreler.
 *  beat         → tek-fikir sahneleri (anlam türleri, söz öbekleri, anlam ilişkileri).
 *                 Kısa ve hızlı — art arda gelen çok sayıda küçük sahnede bekletmemek için.
 */
export type TrkSceneCharacter = "reading" | "forensic" | "structural" | "constellation" | "beat";

export interface TrkSceneTiming {
  /** Bir adımın temel süresi (ms). */
  duration: number;
  /** Ardışık adımlar arası gecikme (ms). */
  stagger: number;
}

export const TRK_SCENE_TIMING: Record<TrkSceneCharacter, TrkSceneTiming> = {
  reading: { duration: 880, stagger: 130 },
  forensic: { duration: 720, stagger: 110 },
  structural: { duration: 800, stagger: 95 },
  constellation: { duration: 820, stagger: 105 },
  beat: { duration: 640, stagger: 90 },
};

import type { CSSProperties } from "react";

/** `data-trk-step` değerini basan yardımcı — bkz. MOTION-GUIDE.md §5. */
export function trkStep(value: number): CSSProperties {
  return { "--trk-step": value } as CSSProperties;
}

/**
 * Görünürlük eşiği — bilinçli olarak 0.
 *
 * NEDEN 0: tam ekran (100dvh) sahnelerde oran tabanlı eşik yanıltıcıdır.
 * Eski değer (0.18 + alttan -%12) sahnenin yalnızca üst şeridi görünürken
 * tetikliyordu; sahne içeriği DİKEY ORTALANDIĞI için animasyon kullanıcı
 * içeriği görmeden bitiyor, ekrana ulaştığında her şey çoktan son karesinde
 * duruyordu (ölçüldü — "hiç animasyon görünmüyor" şikayetinin ana nedeni).
 *
 * Yerine viewport'un ORTA BANDI kullanılır: eşik 0 + üstten/alttan %25 kırpma.
 * Bu bant her boyda öğe için güvenlidir — banttan uzun sahneler geçerken
 * mutlaka kesişir, kısa sahneler de bandın içine girer; hiçbir öğe atlanamaz.
 */
export const TRK_REVEAL_THRESHOLD = 0;

/** Viewport'un orta %50'lik bandı — sahne gerçekten bakılırken oynar. */
export const TRK_REVEAL_ROOT_MARGIN = "-25% 0px -25% 0px";

/**
 * Hızlı scroll koruması: bir sahne hiç oynamadan viewport'un bu kadar üstünde
 * kaldıysa animasyon "kaçırılmış" sayılır ve doğrudan son karesine alınır.
 * Böylece kullanıcı hızlıca aşağı inip geri döndüğünde birikmiş 10 animasyon
 * aynı anda patlamaz; bilgi de kaybolmaz.
 */
export const TRK_SKIP_AHEAD_PX = 400;
