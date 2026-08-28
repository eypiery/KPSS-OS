import { z } from "zod";
import { CANONICAL_SUBJECT_KEYS, hasTopic } from "@kpss/curriculum";
import { MISTAKE_REASONS } from "@/db/schema/taxonomies";
import { MAX_LEARNING_TEXT_LENGTH, MAX_NAME_LENGTH, MAX_TAG_COUNT, MAX_TAG_LENGTH } from "./input-limits";

// CURRICULUM-IDENTITY-NORMALIZE-A: `subjectId` / `topicId` carry canonical
// @kpss/curriculum string keys, not Core `subjects.id` / `topics.id` UUIDs.
const CANONICAL_SUBJECT_KEY_SET = new Set<string>(CANONICAL_SUBJECT_KEYS);

/**
 * Bölüm 6.8/15.4 — Yanlış Defteri kayıt alanları: ders + konu (zorunlu),
 * kaynak, zorluk, hata nedeni (zorunlu, tek seçim — taksonomi tek doğruluk
 * kaynağı `src/db/schema/taxonomies.ts`), doğru düşünce, etiketler.
 * Fotoğraf alanı MVP-sonrası (RT2-14) — Zod şemasına hiç alınmaz.
 * `status`/`consecutive_correct` yalnızca `trg_wa_resolve` ile değişir
 * (RT2-10) — kullanıcı girdisinden asla kabul edilmez.
 *
 * P1-A: application katmanında yaşar — `createWrongAnswerCore` (aynı
 * katman) bu tiplerin sahibidir; `actions/wrong-answers.ts` (adapter) bu
 * şemayı yalnızca istemciden gelen isteği doğrulamak için import eder.
 */
export const wrongAnswerFields = {
  subjectId: z.string().refine((v) => CANONICAL_SUBJECT_KEY_SET.has(v), "Geçersiz ders."),
  topicId: z.string().min(1, "Konu seçimi zorunlu."),
  source: z.string().trim().max(MAX_NAME_LENGTH, `Kaynak en fazla ${MAX_NAME_LENGTH} karakter olabilir.`).nullable().optional(),
  difficulty: z.enum(["kolay", "orta", "zor"], { error: "Geçersiz zorluk seviyesi." }).default("orta"),
  mistakeReason: z.enum(MISTAKE_REASONS, { error: "Geçersiz hata nedeni." }),
  // Wave 2 C-13 — gerçek eğitim içeriği; sınır bilinçli olarak cömert.
  correctReasoning: z
    .string()
    .trim()
    .min(1, "Doğru düşünce zorunlu.")
    .max(MAX_LEARNING_TEXT_LENGTH, `Doğru düşünce en fazla ${MAX_LEARNING_TEXT_LENGTH} karakter olabilir.`),
  tags: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Etiket boş olamaz.")
        .max(MAX_TAG_LENGTH, `Etiket en fazla ${MAX_TAG_LENGTH} karakter olabilir.`),
    )
    .max(MAX_TAG_COUNT, `En fazla ${MAX_TAG_COUNT} etiket eklenebilir.`)
    .default([]),
};

const topicBelongsToSubject = (data: { subjectId: string; topicId: string }) =>
  hasTopic(data.subjectId, data.topicId);
const topicMismatchIssue = {
  message: "Seçilen konu bu derse ait değil.",
  path: ["topicId"] as PropertyKey[],
};

export const createWrongAnswerSchema = z.object(wrongAnswerFields).refine(topicBelongsToSubject, topicMismatchIssue);
export type CreateWrongAnswerInput = z.infer<typeof createWrongAnswerSchema>;

export const updateWrongAnswerSchema = z
  .object({
    ...wrongAnswerFields,
    id: z.string().uuid("Geçersiz kayıt kimliği."),
  })
  .refine(topicBelongsToSubject, topicMismatchIssue);
export type UpdateWrongAnswerInput = z.infer<typeof updateWrongAnswerSchema>;
