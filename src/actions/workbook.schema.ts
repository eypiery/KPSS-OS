import { z } from "zod";

/**
 * Workbook Data Model FINAL §5 (E-1 F-3..F-5) — CN-3..CN-5. Uzunluk/format
 * kısıtı Data Model'de tanımlanmamıştır, burada icat edilmez.
 *
 * Ayrı dosyada tutulur: `workbook.ts` bir `"use server"` modülüdür ve
 * Next.js yalnızca async fonksiyon export'una izin verir (bkz. aynı desen
 * `wrong-answers.schema.ts`'te).
 */
export const createWorkbookCardSchema = z.object({
  topicId: z.string().uuid("Geçersiz konu kimliği."),
  questionFace: z.string().trim().min(1, "Soru yüzü zorunlu."),
  answerFace: z.string().trim().min(1, "Cevap yüzü zorunlu."),
});
export type CreateWorkbookCardInput = z.infer<typeof createWorkbookCardSchema>;

/**
 * Bakım (C5) — Implementation Plan Sprint 3. F-3 (çıpa/topicId) immutable'dır
 * (Data Model FINAL §5) — şemada yer almaz, değiştirilemez.
 */
export const updateWorkbookCardSchema = z.object({
  id: z.string().uuid("Geçersiz kart kimliği."),
  questionFace: z.string().trim().min(1, "Soru yüzü zorunlu."),
  answerFace: z.string().trim().min(1, "Cevap yüzü zorunlu."),
});
export type UpdateWorkbookCardInput = z.infer<typeof updateWorkbookCardSchema>;
