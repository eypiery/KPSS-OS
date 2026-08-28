import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWrongAnswerSchema, updateWrongAnswerSchema } from "@/application/wrong-answers.schema";

/**
 * Bölüm 6.8 (S2-B birim testleri, DB'siz): Yanlış Defteri giriş doğrulaması.
 * `mistake_reason` zorunlu ve tek doğruluk kaynağı taksonomiyle (Bölüm 9,
 * RT2-18) sınırlıdır; `status`/`consecutive_correct` şemaya hiç dahil değildir
 * (yalnızca `trg_wa_resolve` değiştirir — RT2-10).
 */
// CURRICULUM-IDENTITY-NORMALIZE-A: curriculum identity is a canonical
// @kpss/curriculum key pair, not a UUID.
const validInput = {
  subjectId: "matematik",
  topicId: "temel-kavramlar",
  mistakeReason: "dikkat_hatasi",
  correctReasoning: "Test doğru düşünce",
};

describe("createWrongAnswerSchema", () => {
  it("geçerli girdiyi kabul eder ve zorluk/etiket varsayılanlarını uygular", () => {
    const result = createWrongAnswerSchema.safeParse(validInput);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.difficulty).toBe("orta");
      expect(result.data.tags).toEqual([]);
    }
  });

  it.each(["subjectId", "topicId", "mistakeReason", "correctReasoning"])(
    "zorunlu alan '%s' eksikse reddeder",
    (field) => {
      const rest = { ...(validInput as Record<string, unknown>) };
      delete rest[field];
      expect(createWrongAnswerSchema.safeParse(rest).success).toBe(false);
    },
  );

  it("taksonomi dışı bir mistakeReason değerini reddeder", () => {
    const result = createWrongAnswerSchema.safeParse({ ...validInput, mistakeReason: "baska_bir_sey" });
    expect(result.success).toBe(false);
  });

  it("boş correctReasoning'i reddeder (yalnızca boşluk)", () => {
    const result = createWrongAnswerSchema.safeParse({ ...validInput, correctReasoning: "   " });
    expect(result.success).toBe(false);
  });

  it("status veya consecutiveCorrect gibi trigger-yönetimli alanları kabul etmez (şemada yok)", () => {
    const result = createWrongAnswerSchema.safeParse(validInput);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).not.toHaveProperty("status");
      expect(result.data).not.toHaveProperty("consecutiveCorrect");
    }
  });
});

describe("updateWrongAnswerSchema", () => {
  it("id alanını zorunlu kılar", () => {
    expect(updateWrongAnswerSchema.safeParse(validInput).success).toBe(false);
    expect(
      updateWrongAnswerSchema.safeParse({
        ...validInput,
        id: randomUUID(),
      }).success,
    ).toBe(true);
  });
});
