import { describe, expect, it } from "vitest";
import { createExamSchema } from "../exams.schema";
import { createWrongAnswerSchema } from "../wrong-answers.schema";
import { createWorkbookCardSchema } from "../workbook.schema";
import { setTaskStatusSchema } from "../task-schemas";
import { importSchema, MAX_IMPORT_TASKS, MAX_IMPORT_SETTINGS } from "../data-import";
import {
  MAX_EXAM_SUBJECT_RESULTS,
  MAX_EXAM_TOPIC_RESULTS,
  MAX_LEARNING_TEXT_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_TAG_COUNT,
  MAX_TAG_LENGTH,
} from "../input-limits";

/**
 * Red Team Wave 2 — C-13/C-04 (BOUND-01). Her sınır için SINIR ve SINIR+1
 * ayrı ayrı doğrulanır: sınırda kabul, sınırın bir üstünde AÇIK ret
 * (sessiz kırpma YOK).
 */
// Zod v4 UUID doğrulaması RFC-uyumludur (version nibble 1-8, variant nibble
// 8/9/a/b) — rastgele bir "1111-2222-3333-4444" placeholder'ı REDDEDİLİR.
const uuid = "11111111-2222-4333-8444-555555555555";
const rows = (n: number) => Array.from({ length: n }, () => ({}));

function examInput(over: Partial<Record<string, unknown>> = {}) {
  return {
    name: "Deneme",
    type: "genel_deneme" as const,
    totalQuestions: 120,
    subjectResults: [{ subjectId: uuid, correct: 1, wrong: 0, blank: 0 }],
    topicResults: [],
    ...over,
  };
}

describe("exams schema sınırları", () => {
  it("subjectResults: sınırda kabul, sınır+1 ret", () => {
    const item = { subjectId: uuid, correct: 0, wrong: 0, blank: 0 };
    expect(createExamSchema.safeParse(examInput({ subjectResults: Array.from({ length: MAX_EXAM_SUBJECT_RESULTS }, () => item) })).success).toBe(true);
    expect(createExamSchema.safeParse(examInput({ subjectResults: Array.from({ length: MAX_EXAM_SUBJECT_RESULTS + 1 }, () => item) })).success).toBe(false);
  });

  it("topicResults: sınırda kabul, sınır+1 ret", () => {
    const item = { topicId: uuid, correctCount: 0, wrongCount: 0, blankCount: 0 };
    expect(createExamSchema.safeParse(examInput({ topicResults: Array.from({ length: MAX_EXAM_TOPIC_RESULTS }, () => item) })).success).toBe(true);
    expect(createExamSchema.safeParse(examInput({ topicResults: Array.from({ length: MAX_EXAM_TOPIC_RESULTS + 1 }, () => item) })).success).toBe(false);
  });

  it("name ve note uzunluk sınırları", () => {
    expect(createExamSchema.safeParse(examInput({ name: "a".repeat(MAX_NAME_LENGTH) })).success).toBe(true);
    expect(createExamSchema.safeParse(examInput({ name: "a".repeat(MAX_NAME_LENGTH + 1) })).success).toBe(false);
    expect(createExamSchema.safeParse(examInput({ note: "n".repeat(MAX_NOTE_LENGTH) })).success).toBe(true);
    expect(createExamSchema.safeParse(examInput({ note: "n".repeat(MAX_NOTE_LENGTH + 1) })).success).toBe(false);
  });
});

describe("wrong-answers schema sınırları", () => {
  // CURRICULUM-IDENTITY-NORMALIZE-A: canonical @kpss/curriculum key pair.
  const base = {
    subjectId: "matematik",
    topicId: "temel-kavramlar",
    difficulty: "orta" as const,
    mistakeReason: "dikkat_hatasi" as const,
    correctReasoning: "x",
  };

  it("correctReasoning: sınırda kabul, sınır+1 ret", () => {
    expect(createWrongAnswerSchema.safeParse({ ...base, correctReasoning: "x".repeat(MAX_LEARNING_TEXT_LENGTH) }).success).toBe(true);
    expect(createWrongAnswerSchema.safeParse({ ...base, correctReasoning: "x".repeat(MAX_LEARNING_TEXT_LENGTH + 1) }).success).toBe(false);
  });

  it("tags: adet sınırı", () => {
    expect(createWrongAnswerSchema.safeParse({ ...base, tags: Array.from({ length: MAX_TAG_COUNT }, () => "t") }).success).toBe(true);
    expect(createWrongAnswerSchema.safeParse({ ...base, tags: Array.from({ length: MAX_TAG_COUNT + 1 }, () => "t") }).success).toBe(false);
  });

  it("tags: tek etiket uzunluk sınırı", () => {
    expect(createWrongAnswerSchema.safeParse({ ...base, tags: ["t".repeat(MAX_TAG_LENGTH)] }).success).toBe(true);
    expect(createWrongAnswerSchema.safeParse({ ...base, tags: ["t".repeat(MAX_TAG_LENGTH + 1)] }).success).toBe(false);
  });
});

describe("workbook / tasks schema sınırları", () => {
  it("kart yüzleri: sınırda kabul, sınır+1 ret", () => {
    const ok = { topicId: uuid, questionFace: "q".repeat(MAX_LEARNING_TEXT_LENGTH), answerFace: "a" };
    expect(createWorkbookCardSchema.safeParse(ok).success).toBe(true);
    expect(createWorkbookCardSchema.safeParse({ ...ok, questionFace: "q".repeat(MAX_LEARNING_TEXT_LENGTH + 1) }).success).toBe(false);
  });

  it("cancelNote: sınırda kabul, sınır+1 ret", () => {
    const mk = (note: string) => ({ taskId: uuid, status: "iptal" as const, cancelNote: note });
    expect(setTaskStatusSchema.safeParse(mk("n".repeat(MAX_NOTE_LENGTH))).success).toBe(true);
    expect(setTaskStatusSchema.safeParse(mk("n".repeat(MAX_NOTE_LENGTH + 1))).success).toBe(false);
  });
});

describe("import schema sınırları (C-04)", () => {
  const empty = {
    settings: [],
    programDays: [],
    tasks: [],
    studySessions: [],
    exams: [],
    examSubjectResults: [],
    examTopicResults: [],
    wrongAnswers: [],
    srItems: [],
    srReviews: [],
    insights: [],
    dailyMetrics: [],
  };

  it("boş/normal zarf kabul edilir", () => {
    expect(importSchema.safeParse(empty).success).toBe(true);
  });

  it("tasks: sınırda kabul, sınır+1 AÇIK mesajla ret", () => {
    expect(importSchema.safeParse({ ...empty, tasks: rows(MAX_IMPORT_TASKS) }).success).toBe(true);

    const over = importSchema.safeParse({ ...empty, tasks: rows(MAX_IMPORT_TASKS + 1) });
    expect(over.success).toBe(false);
    if (!over.success) {
      const issue = over.error.issues.find((i) => i.code === "too_big");
      expect(issue?.message).toContain("İçe aktarım çok büyük");
      expect(issue?.message).toContain("görevler");
    }
  });

  it("settings: kullanıcı başına tam 1 satır (DB unique(user_id) ile hizalı)", () => {
    expect(importSchema.safeParse({ ...empty, settings: rows(MAX_IMPORT_SETTINGS) }).success).toBe(true);
    expect(importSchema.safeParse({ ...empty, settings: rows(MAX_IMPORT_SETTINGS + 1) }).success).toBe(false);
  });
});
