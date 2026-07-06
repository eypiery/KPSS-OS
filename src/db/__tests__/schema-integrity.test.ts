import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { examSubjectResults, exams, settings, subjects } from "@/db/schema";
import { skipMessage, tryConnect } from "./test-db";

/**
 * Bölüm 26.1 (S0 Entegrasyon):
 *  - RLS politikası — yetkisiz erişim reddediliyor
 *  - settings unique(user_id) tek satır garantisi
 *  - generated `net` kolonu beklenen değeri üretiyor
 *
 * `db` (service-role) test verisini kurar/temizler; `withRlsDb` gerçek
 * `owner_all` RLS politikasının `authenticated` rolü altında nasıl
 * davrandığını doğrular (Bölüm 12).
 */

let dbAvailable = false;
const ownerId = randomUUID();
const strangerId = randomUUID();

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(settings).where(eq(settings.userId, ownerId));
});

describe("RLS — owner_all politikası", () => {
  it("yalnızca kendi user_id'sine ait satırları görünür kılar", async () => {
    if (!dbAvailable) {
      skipMessage("RLS owner_all");
      return;
    }

    await db.insert(settings).values({
      userId: ownerId,
      targetNetTotal: "90.00",
      targetNets: {},
    });

    const asOwner = await withRlsDb(ownerId, (tx) =>
      tx.select().from(settings).where(eq(settings.userId, ownerId)),
    );
    expect(asOwner).toHaveLength(1);

    const asStranger = await withRlsDb(strangerId, (tx) =>
      tx.select().from(settings).where(eq(settings.userId, ownerId)),
    );
    expect(asStranger).toHaveLength(0);
  });
});

describe("settings — unique(user_id)", () => {
  it("aynı user_id için ikinci satırı reddeder", async () => {
    if (!dbAvailable) {
      skipMessage("settings unique(user_id)");
      return;
    }

    await db.insert(settings).values({
      userId: ownerId,
      targetNetTotal: "90.00",
      targetNets: {},
    });

    await expect(
      db.insert(settings).values({
        userId: ownerId,
        targetNetTotal: "80.00",
        targetNets: {},
      }),
    ).rejects.toThrow();
  });
});

describe("exam_subject_results — generated net kolonu", () => {
  it("net = correct - wrong/4.0 hesabını DB'de üretir", async () => {
    if (!dbAvailable) {
      skipMessage("exam_subject_results generated net");
      return;
    }

    const [subject] = await db
      .insert(subjects)
      .values({
        userId: ownerId,
        name: `Test Ders ${randomUUID()}`,
        category: "gy",
        examQuestionCount: 30,
        color: "blue",
        sortOrder: 1,
      })
      .returning({ id: subjects.id });

    const [exam] = await db
      .insert(exams)
      .values({
        userId: ownerId,
        name: "Test Deneme",
        type: "genel_deneme",
        totalQuestions: 120,
      })
      .returning({ id: exams.id });

    const [result] = await db
      .insert(examSubjectResults)
      .values({
        userId: ownerId,
        examId: exam.id,
        subjectId: subject.id,
        correct: 20,
        wrong: 8,
        blank: 2,
      })
      .returning({ net: examSubjectResults.net });

    expect(Number(result.net)).toBeCloseTo(20 - 8 / 4.0, 2);

    // Temizlik — exams cascade ile exam_subject_results'ı da siler.
    await db.delete(exams).where(eq(exams.id, exam.id));
    await db.delete(subjects).where(eq(subjects.id, subject.id));
  });
});
