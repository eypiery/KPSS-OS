import { z } from "zod";
import { MISTAKE_REASONS } from "@/db/schema/taxonomies";

/**
 * Bölüm 6.8/15.4 — Yanlış Defteri kayıt alanları: ders + konu (zorunlu),
 * kaynak, zorluk, hata nedeni (zorunlu, tek seçim — taksonomi tek doğruluk
 * kaynağı `src/db/schema/taxonomies.ts`), doğru düşünce, etiketler.
 * Fotoğraf alanı MVP-sonrası (RT2-14) — Zod şemasına hiç alınmaz.
 * `status`/`consecutive_correct` yalnızca `trg_wa_resolve` ile değişir
 * (RT2-10) — kullanıcı girdisinden asla kabul edilmez.
 *
 * Ayrı dosyada tutulur: `wrong-answers.ts` bir `"use server"` modülüdür ve
 * Next.js yalnızca async fonksiyon export'una izin verir — şema (bir değer)
 * buradan doğrudan export edilemez, birim testler de bu dosyayı kullanır.
 */
export const wrongAnswerFields = {
  subjectId: z.string().uuid("Geçersiz ders kimliği."),
  topicId: z.string().uuid("Geçersiz konu kimliği."),
  source: z.string().trim().max(200, "Kaynak en fazla 200 karakter olabilir.").nullable().optional(),
  difficulty: z.enum(["kolay", "orta", "zor"], { error: "Geçersiz zorluk seviyesi." }).default("orta"),
  mistakeReason: z.enum(MISTAKE_REASONS, { error: "Geçersiz hata nedeni." }),
  correctReasoning: z.string().trim().min(1, "Doğru düşünce zorunlu."),
  tags: z.array(z.string().trim().min(1, "Etiket boş olamaz.")).default([]),
};

export const createWrongAnswerSchema = z.object(wrongAnswerFields);
export type CreateWrongAnswerInput = z.infer<typeof createWrongAnswerSchema>;

export const updateWrongAnswerSchema = z.object({
  ...wrongAnswerFields,
  id: z.string().uuid("Geçersiz kayıt kimliği."),
});
export type UpdateWrongAnswerInput = z.infer<typeof updateWrongAnswerSchema>;
