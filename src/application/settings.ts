import { z } from "zod";

/**
 * SETTINGS-CUTOVER-A: Core settings writes are removed from normal runtime.
 * This module owns only the shared form-validation contract; persistence goes
 * through the standalone Settings API.
 */
const updateSettingsSchema = z.object({
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Gecerli bir tarih girin."),
  targetNetTotal: z.coerce
    .number("Hedef net sayi olmali.")
    .min(0, "Hedef net 0'dan kucuk olamaz.")
    .max(120, "Hedef net 120'den buyuk olamaz."),
  targetNets: z.record(
    z.string().uuid("Gecersiz ders kimligi."),
    z.coerce
      .number("Hedef net sayi olmali.")
      .min(0, "Hedef net 0'dan kucuk olamaz.")
      .max(120, "Hedef net 120'den buyuk olamaz."),
  ),
  dailyReviewCap: z.coerce
    .number("SR gunluk tavani sayi olmali.")
    .int("SR gunluk tavani tam sayi olmali.")
    .min(10, "SR gunluk tavani en az 10 olmali.")
    .max(100, "SR gunluk tavani en fazla 100 olabilir."),
  srDebtThreshold: z.coerce
    .number("SR borc esigi sayi olmali.")
    .int("SR borc esigi tam sayi olmali.")
    .min(0, "SR borc esigi 0'dan kucuk olamaz."),
  theme: z.enum(["dark", "light"], { error: "Gecersiz tema." }),
});

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;

export { updateSettingsSchema };
