import { z } from "zod";

/**
 * Bölüm 22 içgörü yaşam döngüsü — kullanıcı mutasyonlarının paylaşılan
 * doğrulama sözleşmesi.
 *
 * INSIGHTS-CUTOVER-A: içgörü kalıcılığı (aktif → okundu / arsiv) artık Core
 * `insights` tablosuna DEĞİL, standalone Analytics servisine yazılır
 * (`analyticsServiceClient`). Bu modül yalnızca kimlik doğrulamasını taşır.
 */
export const insightIdSchema = z.object({
  id: z.string().uuid("Geçersiz içgörü kimliği."),
});

export type InsightIdInput = z.infer<typeof insightIdSchema>;
