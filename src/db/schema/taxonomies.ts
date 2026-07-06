/**
 * İçerik-taksonomileri (Bölüm 9, RT2-18) — text + check.
 * Enum'ların aksine, 82 gün boyunca evrilebilecek değerler için native
 * enum yerine bilinçli olarak text + check kısıtı kullanılır: yeni değer
 * eklemek/çıkarmak migration değil, tek satır check güncellemesidir.
 *
 * Bu listeler hem SQL check kısıtlarının (bkz. wrong-answers.ts, insights.ts)
 * hem de Zod şemalarının tek doğruluk kaynağıdır.
 */

export const MISTAKE_REASONS = [
  "bilgi_eksigi",
  "dikkat_hatasi",
  "yorum_hatasi",
  "islem_hatasi",
  "sure_baskisi",
  "isaretleme_hatasi",
] as const;

export type MistakeReason = (typeof MISTAKE_REASONS)[number];

export const INSIGHT_TYPES = [
  "zayif_konu",
  "dusus_trendi",
  "yukselis_trendi",
  "tekrar_birikimi",
  "davranissal",
  "sure_yonetimi",
  "agirlik_sapmasi",
  "devir_tikanmasi",
] as const;

export type InsightType = (typeof INSIGHT_TYPES)[number];
