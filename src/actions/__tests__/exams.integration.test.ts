import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import {
  examSubjectResults,
  examTopicResults,
  exams,
  programDays,
  subjects,
  tasks,
  topics,
} from "@/db/schema";
import { createExamCore, deleteExamCore, updateExamCore } from "../exams";
import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * Implementation Plan S3 (Entegrasyon): deneme kaydı (ders sonuçları +
 * `net` generated column + opsiyonel konu sonuçları); kayıt sonrası
 * bugüne `deneme_analizi` görevinin otomatik eklenmesi; düzenlemenin alt
 * satırları doğru değiştirmesi; silmenin cascade ile temiz gitmesi.
 */
const userId = randomUUID();
let dbAvailable = false;
let subjectId: string;
let subjectId2: string;
let topicId: string;
let todayStr: string;
let todayDayId: string;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;

  const [{ today }] = await db.execute<{ today: string }>(sql`select app_today()::text as today`);
  todayStr = today;

  const [subject] = await db
    .insert(subjects)
    .values({
      userId,
      name: `Test Ders ${randomUUID()}`,
      category: "gy",
      examQuestionCount: 30,
      color: "blue",
      sortOrder: 1,
    })
    .returning({ id: subjects.id });
  subjectId = subject.id;

  const [subject2] = await db
    .insert(subjects)
    .values({
      userId,
      name: `Test Ders 2 ${randomUUID()}`,
      category: "gk",
      examQuestionCount: 20,
      color: "amber",
      sortOrder: 2,
    })
    .returning({ id: subjects.id });
  subjectId2 = subject2.id;

  const [topic] = await db
    .insert(topics)
    .values({ userId, subjectId, name: `Test Konu ${randomUUID()}`, sortOrder: 1 })
    .returning({ id: topics.id });
  topicId = topic.id;

  const [day] = await db
    .insert(programDays)
    .values({ userId, date: todayStr, dayNumber: 1, phase: "temel" })
    .returning({ id: programDays.id });
  todayDayId = day.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(tasks).where(eq(tasks.userId, userId));
  await db.delete(exams).where(eq(exams.userId, userId));
  await db.delete(programDays).where(eq(programDays.userId, userId));
  await db.delete(topics).where(eq(topics.userId, userId));
  await db.delete(subjects).where(eq(subjects.userId, userId));
});

describe("createExamCore", () => {
  it("ders sonuçlarını generated net ile kaydeder ve bugüne deneme_analizi görevi ekler", async () => {
    if (!dbAvailable) {
      skipMessage("createExamCore");
      return;
    }

    const result = await withRlsDb(userId, (tx) =>
      createExamCore(tx, userId, {
        name: "Test Genel Deneme",
        publisher: "Test Yayınevi",
        type: "genel_deneme",
        durationMin: 130,
        totalQuestions: 120,
        note: null,
        subjectResults: [
          { subjectId, correct: 20, wrong: 8, blank: 2 },
          { subjectId: subjectId2, correct: 15, wrong: 4, blank: 1 },
        ],
        topicResults: [],
      }),
    );

    const results = await db
      .select()
      .from(examSubjectResults)
      .where(eq(examSubjectResults.examId, result.id));
    expect(results).toHaveLength(2);
    const first = results.find((r) => r.subjectId === subjectId)!;
    expect(Number(first.net)).toBeCloseTo(20 - 8 / 4, 5);

    const analysisTasks = await db
      .select({ title: tasks.title, type: tasks.type })
      .from(tasks)
      .where(and(eq(tasks.programDayId, todayDayId), eq(tasks.type, "deneme_analizi")));
    expect(analysisTasks).toHaveLength(1);
    expect(analysisTasks[0].title).toContain("Test Genel Deneme");
  });

  it("opsiyonel konu kırılımını kaydeder", async () => {
    if (!dbAvailable) {
      skipMessage("createExamCore — konu kırılımı");
      return;
    }

    const result = await withRlsDb(userId, (tx) =>
      createExamCore(tx, userId, {
        name: "Test Deneme 2",
        type: "gy_brans",
        totalQuestions: 40,
        subjectResults: [{ subjectId, correct: 10, wrong: 2, blank: 0 }],
        topicResults: [{ topicId, correctCount: 8, wrongCount: 2, blankCount: 0 }],
      }),
    );

    const topicRows = await db
      .select()
      .from(examTopicResults)
      .where(eq(examTopicResults.examId, result.id));
    expect(topicRows).toHaveLength(1);
    expect(topicRows[0]).toMatchObject({ correctCount: 8, wrongCount: 2 });
  });

  it("bugün için program günü yoksa görev eklemeden sessizce devam eder", async () => {
    if (!dbAvailable) {
      skipMessage("createExamCore — program günü yok");
      return;
    }

    // Bu testin kendi kullanıcısı yok — bugünün program günü olmayan ayrı bir kullanıcı kullan.
    const isolatedUserId = randomUUID();
    const [subject] = await db
      .insert(subjects)
      .values({
        userId: isolatedUserId,
        name: `Izole Ders ${randomUUID()}`,
        category: "gy",
        examQuestionCount: 30,
        color: "blue",
        sortOrder: 1,
      })
      .returning({ id: subjects.id });

    const result = await withRlsDb(isolatedUserId, (tx) =>
      createExamCore(tx, isolatedUserId, {
        name: "Program Günü Yok Denemesi",
        type: "konu_denemesi",
        totalQuestions: 10,
        subjectResults: [{ subjectId: subject.id, correct: 5, wrong: 0, blank: 0 }],
        topicResults: [],
      }),
    );

    expect(result.id).toBeDefined();

    await db.delete(exams).where(eq(exams.userId, isolatedUserId));
    await db.delete(subjects).where(eq(subjects.userId, isolatedUserId));
  });
});

describe("updateExamCore", () => {
  it("meta ve alt satırları değiştirir (eskiler silinip yenisiyle yazılır)", async () => {
    if (!dbAvailable) {
      skipMessage("updateExamCore");
      return;
    }

    const created = await withRlsDb(userId, (tx) =>
      createExamCore(tx, userId, {
        name: "İlk Ad",
        type: "genel_deneme",
        totalQuestions: 120,
        subjectResults: [{ subjectId, correct: 10, wrong: 10, blank: 0 }],
        topicResults: [],
      }),
    );

    await withRlsDb(userId, (tx) =>
      updateExamCore(tx, userId, {
        id: created.id,
        name: "Düzeltilmiş Ad",
        type: "genel_deneme",
        totalQuestions: 120,
        subjectResults: [
          { subjectId, correct: 25, wrong: 0, blank: 0 },
          { subjectId: subjectId2, correct: 18, wrong: 2, blank: 0 },
        ],
        topicResults: [],
      }),
    );

    const [exam] = await db.select({ name: exams.name }).from(exams).where(eq(exams.id, created.id));
    expect(exam.name).toBe("Düzeltilmiş Ad");

    const results = await db
      .select()
      .from(examSubjectResults)
      .where(eq(examSubjectResults.examId, created.id));
    expect(results).toHaveLength(2);
    const updatedFirst = results.find((r) => r.subjectId === subjectId)!;
    expect(updatedFirst.correct).toBe(25);
    expect(updatedFirst.wrong).toBe(0);
  });
});

describe("deleteExamCore", () => {
  it("silme alt satırları cascade ile temiz götürür", async () => {
    if (!dbAvailable) {
      skipMessage("deleteExamCore");
      return;
    }

    const created = await withRlsDb(userId, (tx) =>
      createExamCore(tx, userId, {
        name: "Silinecek Deneme",
        type: "genel_deneme",
        totalQuestions: 120,
        subjectResults: [{ subjectId, correct: 5, wrong: 5, blank: 0 }],
        topicResults: [{ topicId, correctCount: 3, wrongCount: 2, blankCount: 0 }],
      }),
    );

    await withRlsDb(userId, (tx) => deleteExamCore(tx, userId, created.id));

    const examRows = await db.select().from(exams).where(eq(exams.id, created.id));
    expect(examRows).toHaveLength(0);
    const subjectResultRows = await db
      .select()
      .from(examSubjectResults)
      .where(eq(examSubjectResults.examId, created.id));
    expect(subjectResultRows).toHaveLength(0);
    const topicResultRows = await db
      .select()
      .from(examTopicResults)
      .where(eq(examTopicResults.examId, created.id));
    expect(topicResultRows).toHaveLength(0);
  });
});
