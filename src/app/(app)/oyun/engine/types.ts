/**
 * HIZLI TUR — oyun çekirdeği tipleri.
 *
 * Bu dosya SAF veridir: React, DB veya Next.js bağımlılığı YOKTUR. Amaç,
 * çekirdeğin (havuz üretimi, puanlama, durum makinesi) Node ortamında
 * doğrudan test edilebilmesidir (`vitest.config.ts` → environment: "node").
 *
 * İÇERİK SÖZLEŞMESİ — soru metinlerinin TAMAMI mevcut ders içeriğinden
 * (`notlar/lesson/content/*.ts` → `LessonSection`) gelir. Burada hiçbir
 * soru, cevap veya açıklama ÜRETİLMEZ; yalnızca yazılmış olan içerik
 * yeniden düzenlenir (bkz. `pool.ts` başlığındaki uzun gerekçe).
 */

/**
 * Cevap metninin BİÇİMİ. Bir soruya çeldirici seçilirken yalnızca aynı
 * biçimdeki gerçek cevaplar kullanılır — yoksa "1932." ile "Kadın-erkek
 * eşitliği." yan yana gelir ve doğru şık uzunluğundan belli olur.
 *
 * DİKKAT: Bu bir ZORLUK etiketi DEĞİLDİR. İçerikte zorluk metaverisi
 * bulunmadığından oyun zorluk kademesi kullanmaz (bkz. final rapor).
 */
export type AnswerShape = "yil" | "tarih" | "sayi" | "metin";

/** Geri bildirimde gösterilen açıklama — her zaman ders içeriğinden alınır. */
export type ItemExplanation = {
  /** `hata` = bölümün yazılı "sık yapılan hata"sı; `kural` = bölümün kuralı. */
  kind: "hata" | "kural";
  text: string;
};

/**
 * Havuzdaki bir aday soru. Şıklar HENÜZ karıştırılmamıştır — karıştırma
 * tura özgüdür ve sunucunun ürettiği tohumla yapılır (bkz. `materializeRun`).
 */
export type ItemCandidate = {
  /** Kararlı kimlik: `${topicSlug}#${step}` — tohumdan bağımsız, tekrarlanabilir. */
  id: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  correct: string;
  /** En az 3 — daha azı varsa aday hiç üretilmez (uydurma şık YOK). */
  distractors: string[];
  shape: AnswerShape;
  explanation: ItemExplanation;
};

/** İstemciye gönderilen, oynanabilir hâle getirilmiş soru. */
export type GameItem = {
  id: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  shape: AnswerShape;
  explanation: ItemExplanation;
  /**
   * Bu soru için tanınan süre (ms). OKUMA UZUNLUĞUNDAN türetilir, zorluk
   * tahmininden değil — uzun Türkçe soruları cezalandırmamak için.
   */
  timeLimitMs: number;
  /** Kaynağa dönüş — "Konuya git". */
  href: string;
};

/** Bir turun kapsamı. Sunucu doğrular; istemci asla userId göndermez. */
export type RunScope =
  | { mode: "karisik" }
  | { mode: "ders"; subjectSlug: string }
  | { mode: "konu"; subjectSlug: string; topicSlug: string };

/** Sunucunun ürettiği tur. `runId` aynı zamanda karıştırma tohumudur. */
export type RunBlueprint = {
  runId: string;
  scope: RunScope;
  scopeLabel: string;
  items: GameItem[];
};

/** Tek bir sorunun sonucu — sonuç ekranı ve "yanlışları çalış" bunu kullanır. */
export type AnswerRecord = {
  itemId: string;
  /** `null` = süre doldu (cevap verilmedi). */
  selectedIndex: number | null;
  isCorrect: boolean;
  points: number;
  /** Bu cevaptan SONRAKİ kombo değeri. */
  comboAfter: number;
  elapsedMs: number;
};

/** Bir turda oynanan soru sayısı — sabit ve sınırlı (tek seferde yüklenir). */
export const RUN_LENGTH = 10;
