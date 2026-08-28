import { z } from "zod";

/**
 * Bölüm 6.13 — Ayarlar kapsamı: sınav tarihi, hedef net (toplam + ders
 * bazlı), SR günlük tavanı, SR borç eşiği, tema. DB check kısıtlarıyla
 * birebir aynı sınırlar (Bölüm 10.1): `dailyReviewCap` 10–100,
 * `srDebtThreshold` ≥ 0.
 *
 * SETTINGS-CUTOVER-A: Core `settings` yazımları normal runtime'dan kaldırıldı.
 * Bu modül yalnızca paylaşılan form-doğrulama sözleşmesini taşır; kalıcılık
 * standalone Settings API üzerinden gerçekleşir (`settingsServiceClient`).
 */
const updateSettingsSchema = z.object({
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Geçerli bir tarih girin."),
  targetNetTotal: z.coerce
    .number("Hedef net sayı olmalı.")
    .min(0, "Hedef net 0'dan küçük olamaz.")
    .max(120, "Hedef net 120'den büyük olamaz."),
  targetNets: z.record(
    z.string().uuid("Geçersiz ders kimliği."),
    z.coerce
      .number("Hedef net sayı olmalı.")
      .min(0, "Hedef net 0'dan küçük olamaz.")
      .max(120, "Hedef net 120'den büyük olamaz."),
  ),
  dailyReviewCap: z.coerce
    .number("SR günlük tavanı sayı olmalı.")
    .int("SR günlük tavanı tam sayı olmalı.")
    .min(10, "SR günlük tavanı en az 10 olmalı.")
    .max(100, "SR günlük tavanı en fazla 100 olabilir."),
  srDebtThreshold: z.coerce
    .number("SR borç eşiği sayı olmalı.")
    .int("SR borç eşiği tam sayı olmalı.")
    .min(0, "SR borç eşiği 0'dan küçük olamaz."),
  theme: z.enum(["dark", "light"], { error: "Geçersiz tema." }),
});

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;

export { updateSettingsSchema };
