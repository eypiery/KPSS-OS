import { z } from "zod";
import { MAX_LEARNING_TEXT_LENGTH } from "./input-limits";

/**
 * Workbook Data Model FINAL §5 (E-1 F-3..F-5) — CN-3..CN-5. Uzunluk/format
 * kısıtı Data Model'de tanımlanmamıştır, burada icat edilmez.
 *
 * P1-A: application katmanında yaşar — `createWorkbookCardCore`/
 * `updateWorkbookCardCore` (aynı katman) bu tiplerin sahibidir;
 * `actions/workbook.ts` (adapter) bu şemayı yalnızca istemciden gelen
 * isteği doğrulamak için import eder.
 */
export const createWorkbookCardSchema = z.object({
  topicId: z.string().uuid("Geçersiz konu kimliği."),
  questionFace: z.string().trim().min(1, "Soru yüzü zorunlu.").max(MAX_LEARNING_TEXT_LENGTH, `Soru yüzü en fazla ${MAX_LEARNING_TEXT_LENGTH} karakter olabilir.`),
  answerFace: z.string().trim().min(1, "Cevap yüzü zorunlu.").max(MAX_LEARNING_TEXT_LENGTH, `Cevap yüzü en fazla ${MAX_LEARNING_TEXT_LENGTH} karakter olabilir.`),
});
export type CreateWorkbookCardInput = z.infer<typeof createWorkbookCardSchema>;

/**
 * Bakım (C5) — Implementation Plan Sprint 3. F-3 (çıpa/topicId) immutable'dır
 * (Data Model FINAL §5) — şemada yer almaz, değiştirilemez.
 */
export const updateWorkbookCardSchema = z.object({
  id: z.string().uuid("Geçersiz kart kimliği."),
  questionFace: z.string().trim().min(1, "Soru yüzü zorunlu.").max(MAX_LEARNING_TEXT_LENGTH, `Soru yüzü en fazla ${MAX_LEARNING_TEXT_LENGTH} karakter olabilir.`),
  answerFace: z.string().trim().min(1, "Cevap yüzü zorunlu.").max(MAX_LEARNING_TEXT_LENGTH, `Cevap yüzü en fazla ${MAX_LEARNING_TEXT_LENGTH} karakter olabilir.`),
});
export type UpdateWorkbookCardInput = z.infer<typeof updateWorkbookCardSchema>;
