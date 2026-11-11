/**
 * Bölüm 3.4 — Disiplin Skoru (0–100, günlük):
 *   disiplin = 0.50 × görevTamamlamaOranı
 *            + 0.30 × soruHedefiGerçekleşmeOranı (üst sınır %100; fazla soru bonus vermez)
 *            + 0.20 × tekrarTamamlamaOranı
 *
 * Sıfır-payda kuralı (RT2-13): planlanan görev sayısı 0 ise (buffer günü,
 * ilan edilen dinlenme günü, sınav günü) disiplin hesaplanmaz — gün nötrdür,
 * `null` döner. Çağıran taraf (report.ts) bu günde streak'i kırmaz.
 *
 * W4-O — formülün TEK uygulaması artık `@kpss/contracts` içindeki
 * `learner-home-metrics.ts`'tedir (BFF ve read-api aynı fonksiyonu çağırır;
 * ikinci bir kopya kayamaz). Bu modül onu yalnızca yeniden dışa aktarır —
 * mevcut tüm `@/domain/discipline` importları ve testleri değişmeden çalışır.
 */
export { calculateDisciplineScore } from "@kpss/contracts";
export type { DisciplineInput } from "@kpss/contracts";
