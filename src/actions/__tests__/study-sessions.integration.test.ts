import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import {
  dailyMetrics,
  programDays,
  studySessions,
  subjects,
  tasks,
  topics,
} from "@/db/schema";
import {
  createStudySessionCore,
  deleteStudySessionCore,
  updateStudySessionCore,
} from "../study-sessions";
import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * Implementation Plan Bölüm 26.1 (S1 Entegrasyon):
 *  - "Quick Log transaction'ı (SUM türevi, çift-say yok — RT2-05)"
 *  - "düzeltme/silme sonrası canonical ham veri korunur; non-cron snapshot yazmaz" (RT2-04)
 *
 * Tek kullanıcı, tek program günü + tek soru_cozumu görevi kurulur; her
 * testten sonra tüm disposable veriler temizlenir.
 */
const userId = randomUUID();
const testDate = "2030-01-15"; // gerçek 82 günlük programla çakışmaz (farklı user_id zaten yeterli)
let dbAvailable = false;

let subjectId: string;
let topicId: string;
let programDayId: string;
let taskId: string; // target_questions = 30

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;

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

  const [topic] = await db
    .insert(topics)
    .values({ userId, subjectId, name: `Test Konu ${randomUUID()}`, sortOrder: 1 })
    .returning({ id: topics.id });
  topicId = topic.id;

  const [day] = await db
    .insert(programDays)
    .values({ userId, date: testDate, dayNumber: 1, phase: "temel" })
    .returning({ id: programDays.id });
  programDayId = day.id;

  const [task] = await db
    .insert(tasks)
    .values({
      userId,
      programDayId,
      subjectId,
      topicId,
      type: "soru_cozumu",
      title: "Test — 30 soru",
      targetQuestions: 30,
      sortOrder: 1,
    })
    .returning({ id: tasks.id });
  taskId = task.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, userId));
  await db.delete(studySessions).where(eq(studySessions.userId, userId));
  await db.delete(tasks).where(eq(tasks.userId, userId));
  await db.delete(programDays).where(eq(programDays.userId, userId));
  await db.delete(topics).where(eq(topics.userId, userId));
  await db.delete(subjects).where(eq(subjects.userId, userId));
});

describe("createStudySessionCore — SUM türevi (RT2-05)", () => {
  it("hedefe yalnızca iki kısmi kaydın toplamı ulaştığında görev tamamlanır (çift-say yok)", async () => {
    if (!dbAvailable) {
      skipMessage("createStudySessionCore SUM türevi");
      return;
    }

    await withRlsDb(userId, (tx) =>
      createStudySessionCore(tx, userId, {
        subjectId,
        topicId,
        taskId,
        questionCount: 15,
        correct: 15,
        wrong: 0,
        blank: 0,
      }),
    );

    const [afterFirst] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, taskId));
    expect(afterFirst.status).toBe("bekliyor");

    await withRlsDb(userId, (tx) =>
      createStudySessionCore(tx, userId, {
        subjectId,
        topicId,
        taskId,
        questionCount: 15,
        correct: 10,
        wrong: 5,
        blank: 0,
      }),
    );

    const [afterSecond] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, taskId));
    expect(afterSecond.status).toBe("tamamlandi");

    const sessionCount = await db
      .select()
      .from(studySessions)
      .where(and(eq(studySessions.taskId, taskId), eq(studySessions.userId, userId)));
    expect(sessionCount).toHaveLength(2);
  });
});

describe("updateStudySessionCore / deleteStudySessionCore — düzeltme sonrası (RT2-04/05)", () => {
  it("düzeltme SUM'u hedefin altına çekerse görev bekliyor'a döner ve Core daily_metrics yazmaz", async () => {
    if (!dbAvailable) {
      skipMessage("updateStudySessionCore reconciliation without Core daily_metrics write");
      return;
    }

    const summary = await withRlsDb(userId, (tx) =>
      createStudySessionCore(tx, userId, {
        subjectId,
        topicId,
        taskId,
        questionCount: 30,
        correct: 30,
        wrong: 0,
        blank: 0,
      }),
    );

    const [completed] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, taskId));
    expect(completed.status).toBe("tamamlandi");

    // Düzelt: 30 → 10 soru (hedefin altına düşer)
    await withRlsDb(userId, (tx) =>
      updateStudySessionCore(tx, userId, {
        id: summary.id,
        subjectId,
        topicId,
        taskId,
        questionCount: 10,
        correct: 10,
        wrong: 0,
        blank: 0,
      }),
    );

    const [afterUpdate] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, taskId));
    expect(afterUpdate.status).toBe("bekliyor");

    const snapshots = await db.select().from(dailyMetrics).where(eq(dailyMetrics.userId, userId));
    expect(snapshots).toHaveLength(0);
  });

  it("silme sonrası görev bekliyor'a döner ve Core daily_metrics yazmaz", async () => {
    if (!dbAvailable) {
      skipMessage("deleteStudySessionCore without Core daily_metrics write");
      return;
    }

    const summary = await withRlsDb(userId, (tx) =>
      createStudySessionCore(tx, userId, {
        subjectId,
        topicId,
        taskId,
        questionCount: 20,
        correct: 15,
        wrong: 5,
        blank: 0,
      }),
    );

    await withRlsDb(userId, (tx) => deleteStudySessionCore(tx, userId, summary.id));

    const remaining = await db
      .select()
      .from(studySessions)
      .where(eq(studySessions.userId, userId));
    expect(remaining).toHaveLength(0);

    const snapshots = await db.select().from(dailyMetrics).where(eq(dailyMetrics.userId, userId));
    expect(snapshots).toHaveLength(0);

    const [task] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, taskId));
    expect(task.status).toBe("bekliyor");
  });
});
