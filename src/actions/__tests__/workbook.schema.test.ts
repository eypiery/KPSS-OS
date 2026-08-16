import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorkbookCardSchema, updateWorkbookCardSchema } from "@/application/workbook.schema";

/**
 * Implementation Plan S2 (birim testleri, DB'siz): FL-1/FL-2 — boş soru/cevap
 * yüzü reddedilir (CN-4/CN-5'in uygulama katmanındaki karşılığı).
 */
const validInput = {
  topicId: randomUUID(),
  questionFace: "Soru metni",
  answerFace: "Cevap metni",
};

describe("createWorkbookCardSchema", () => {
  it("geçerli girdiyi kabul eder", () => {
    const result = createWorkbookCardSchema.safeParse(validInput);
    expect(result.success).toBe(true);
  });

  it("geçersiz topicId'yi reddeder", () => {
    const result = createWorkbookCardSchema.safeParse({ ...validInput, topicId: "not-a-uuid" });
    expect(result.success).toBe(false);
  });

  it("boş questionFace'i reddeder (FL-1, yalnızca boşluk dahil)", () => {
    expect(createWorkbookCardSchema.safeParse({ ...validInput, questionFace: "" }).success).toBe(false);
    expect(createWorkbookCardSchema.safeParse({ ...validInput, questionFace: "   " }).success).toBe(false);
  });

  it("boş answerFace'i reddeder (FL-2, yalnızca boşluk dahil)", () => {
    expect(createWorkbookCardSchema.safeParse({ ...validInput, answerFace: "" }).success).toBe(false);
    expect(createWorkbookCardSchema.safeParse({ ...validInput, answerFace: "   " }).success).toBe(false);
  });

  it("baştaki/sondaki boşlukları kırpar", () => {
    const result = createWorkbookCardSchema.safeParse({
      ...validInput,
      questionFace: "  Soru  ",
      answerFace: "  Cevap  ",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.questionFace).toBe("Soru");
      expect(result.data.answerFace).toBe("Cevap");
    }
  });
});

describe("updateWorkbookCardSchema", () => {
  const validUpdate = { id: randomUUID(), questionFace: "Soru", answerFace: "Cevap" };

  it("geçerli girdiyi kabul eder", () => {
    expect(updateWorkbookCardSchema.safeParse(validUpdate).success).toBe(true);
  });

  it("id alanını zorunlu kılar", () => {
    const rest = { ...(validUpdate as Record<string, unknown>) };
    delete rest.id;
    expect(updateWorkbookCardSchema.safeParse(rest).success).toBe(false);
  });

  it("boş questionFace/answerFace'i reddeder (FL-1/FL-2)", () => {
    expect(updateWorkbookCardSchema.safeParse({ ...validUpdate, questionFace: "  " }).success).toBe(false);
    expect(updateWorkbookCardSchema.safeParse({ ...validUpdate, answerFace: "  " }).success).toBe(false);
  });

  it("topicId'yi kabul etmez (F-3 immutable — şemada hiç yok)", () => {
    const result = updateWorkbookCardSchema.safeParse({ ...validUpdate, topicId: randomUUID() });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).not.toHaveProperty("topicId");
    }
  });
});
