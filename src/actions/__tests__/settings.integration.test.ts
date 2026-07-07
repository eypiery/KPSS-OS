import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { settings, subjects } from "@/db/schema";
import { updateSettingsCore } from "../settings";
import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * S4-C — Bölüm 6.13: updateSettingsCore, `settings` tablosunun tüm
 * parametrelerini ve `subjects.exam_question_count` (ders ağırlığı, V3)
 * satırlarını aynı transaction'da günceller. DB check kısıtlarıyla uyumlu
 * değerler kullanılır (daily_review_cap 10–100, sr_debt_threshold ≥ 0).
 */
const userId = randomUUID();
let dbAvailable = false;
let subjectId: string;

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

  await db.insert(settings).values({
    userId,
    examDate: "2026-10-04",
    targetNetTotal: "90.00",
    targetNets: { [subjectId]: "20.00" },
    dailyReviewCap: 40,
    srDebtThreshold: 15,
    theme: "dark",
  });
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(settings).where(eq(settings.userId, userId));
  await db.delete(subjects).where(eq(subjects.userId, userId));
});

describe("updateSettingsCore", () => {
  it("settings alanlarını ve ders ağırlığını (subjects.exam_question_count) aynı anda günceller", async () => {
    if (!dbAvailable) {
      skipMessage("updateSettingsCore");
      return;
    }

    await withRlsDb(userId, (tx) =>
      updateSettingsCore(tx, userId, {
        examDate: "2026-11-01",
        targetNetTotal: 95,
        targetNets: { [subjectId]: 22.5 },
        dailyReviewCap: 50,
        srDebtThreshold: 20,
        theme: "light",
        subjectWeights: [{ subjectId, examQuestionCount: 35 }],
      }),
    );

    const [row] = await db.select().from(settings).where(eq(settings.userId, userId));
    expect(row.examDate).toBe("2026-11-01");
    expect(Number(row.targetNetTotal)).toBeCloseTo(95, 2);
    expect(row.targetNets).toMatchObject({ [subjectId]: "22.50" });
    expect(row.dailyReviewCap).toBe(50);
    expect(row.srDebtThreshold).toBe(20);
    expect(row.theme).toBe("light");

    const [updatedSubject] = await db.select().from(subjects).where(eq(subjects.id, subjectId));
    expect(updatedSubject.examQuestionCount).toBe(35);
  });
});
