import { eq } from "drizzle-orm";
import { z } from "zod";
import type { RlsTx } from "@/db/rls-client";
import { settings } from "@/db/schema";

/**
 * Bölüm 6.13 — Ayarlar kapsamı: sınav tarihi, hedef net (toplam + ders
 * bazlı), SR günlük tavanı, SR borç eşiği, tema. DB check kısıtlarıyla
 * birebir aynı sınırlar (Bölüm 10.1): `dailyReviewCap` 10–100,
 * `srDebtThreshold` ≥ 0.
 *
 * P1-B: `subjects.exam_question_count` (eski "ders sınav ağırlığı" alanı)
 * ARTIK BURADAN YAZILAMAZ. `subjects` global katalog olduğundan (Phase1_
 * Multiuser_Migration_Plan.md §6) `exam_question_count` gerçek KPSS sınav
 * yapısının canonical metadata'sıdır — bir kullanıcının onu "düzenlemesi"
 * tüm kullanıcılar için kataloğu değiştirirdi. RLS bunu zaten engelliyor
 * (yalnızca service-role global katalog yazabilir); `subjectWeights` alanı
 * bu yüzden şemadan tamamen kaldırıldı, sessizce yok sayılmıyor.
 *
 * P1-A: application katmanında yaşar. `changePassword` (DB/business logic
 * içermeyen, doğrudan Supabase Auth API çağrısı) burada YOK — o tamamen
 * adapter niteliğinde olduğundan `actions/settings.ts`'te kalır.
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

export async function updateSettingsCore(
  tx: RlsTx,
  userId: string,
  data: UpdateSettingsInput,
): Promise<void> {
  // `target_nets` jsonb'i string-formatlı sayılar saklar (ör. "13.50") —
  // mevcut tüketicide (denemeler/[id]/analiz/data.ts) zaten kurulu format.
  const targetNets: Record<string, string> = {};
  for (const [subjectId, net] of Object.entries(data.targetNets)) {
    targetNets[subjectId] = net.toFixed(2);
  }

  await tx
    .update(settings)
    .set({
      examDate: data.examDate,
      targetNetTotal: data.targetNetTotal.toFixed(2),
      targetNets,
      dailyReviewCap: data.dailyReviewCap,
      srDebtThreshold: data.srDebtThreshold,
      theme: data.theme,
    })
    .where(eq(settings.userId, userId));
}
