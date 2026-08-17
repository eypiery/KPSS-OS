import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { settings, subjects } from "@/db/schema";
import { updateSettingsCore } from "@/application/settings";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * S4-C — Bölüm 6.13: `updateSettingsCore`, `settings` tablosunun tüm
 * parametrelerini günceller. DB check kısıtlarıyla uyumlu değerler
 * kullanılır (daily_review_cap 10–100, sr_debt_threshold ≥ 0).
 *
 * P1-B: `subjects.exam_question_count` (eski "ders ağırlığı" alanı) ARTIK
 * BURADAN YAZILAMAZ — `subjects` global katalog olduğundan (Phase1_
 * Multiuser_Migration_Plan.md §6) `subjectWeights` şemadan tamamen
 * kaldırıldı (application/settings.ts dosya başı notu). Bu test artık
 * `subjects`'in DEĞİŞMEDİĞİNİ doğrular — bilinçli davranış değişikliği.
 */
let userId: string;
let dbAvailable = false;
let subjectId: string;

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  userId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(userId).catch(() => {});
});

beforeEach(async () => {
  if (!dbAvailable) return;

  [{ subjectId }] = await pickTopicFixtures(1);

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
});

describe("updateSettingsCore", () => {
  it("settings alanlarını günceller, global subjects'e dokunmaz", async () => {
    if (!dbAvailable) {
      skipMessage("updateSettingsCore");
      return;
    }

    const [beforeSubject] = await db.select().from(subjects).where(eq(subjects.id, subjectId));

    await withRlsDb(userId, (tx) =>
      updateSettingsCore(tx, userId, {
        examDate: "2026-11-01",
        targetNetTotal: 95,
        targetNets: { [subjectId]: 22.5 },
        dailyReviewCap: 50,
        srDebtThreshold: 20,
        theme: "light",
      }),
    );

    const [row] = await db.select().from(settings).where(eq(settings.userId, userId));
    expect(row.examDate).toBe("2026-11-01");
    expect(Number(row.targetNetTotal)).toBeCloseTo(95, 2);
    expect(row.targetNets).toMatchObject({ [subjectId]: "22.50" });
    expect(row.dailyReviewCap).toBe(50);
    expect(row.srDebtThreshold).toBe(20);
    expect(row.theme).toBe("light");

    // P1-B invariant — global katalog kullanıcı ayarları güncellemesinden
    // hiç etkilenmez (Phase1_Multiuser_Migration_Plan.md §6/§7).
    const [afterSubject] = await db.select().from(subjects).where(eq(subjects.id, subjectId));
    expect(afterSubject.examQuestionCount).toBe(beforeSubject.examQuestionCount);
  });
});
