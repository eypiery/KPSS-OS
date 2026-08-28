import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { programDays, tasks } from "@/db/schema/legacy";
import { setTaskStatusCore } from "@/application/tasks";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * P1-A — `setTaskStatusCore` (application/tasks.ts) daha önce ayrı bir
 * fonksiyon değildi; `actions/tasks.ts`teki `"use server"` fonksiyonunun
 * İÇİNDE satır içi yazılıydı. Bu testler, çıkarma sırasında davranışın
 * (Bölüm 6.6 durum makinesi: tamamlandi/bekliyor/iptal + `trg_task_
 * completed_at`in `completed_at`ı yazması/null'laması) birebir korunduğunu
 * doğrular — repodaki diğer tüm `*Core` fonksiyonları için zaten var olan
 * entegrasyon testi desenine uygun (bkz. program.integration.test.ts).
 */
let userId: string;
let otherUserId: string;
let dbAvailable = false;
let dayId: string;

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  userId = await createTestAuthUser();
  otherUserId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(userId).catch(() => {});
  await deleteTestAuthUser(otherUserId).catch(() => {});
});

beforeEach(async () => {
  if (!dbAvailable) return;

  const [day] = await db
    .insert(programDays)
    .values({ userId, date: "2031-03-01", dayNumber: 1, phase: "temel" })
    .returning({ id: programDays.id });
  dayId = day.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(tasks).where(eq(tasks.userId, userId));
  await db.delete(programDays).where(eq(programDays.userId, userId));
});

describe("setTaskStatusCore", () => {
  it("bekliyor → tamamlandi geçişinde completed_at trigger'la set edilir", async () => {
    if (!dbAvailable) {
      skipMessage("setTaskStatusCore tamamlandi geçişi");
      return;
    }

    const [task] = await db
      .insert(tasks)
      .values({
        userId,
        programDayId: dayId,
        type: "konu_calisma",
        title: "Test görevi",
        status: "bekliyor",
        sortOrder: 1,
      })
      .returning({ id: tasks.id });

    await withRlsDb(userId, (tx) =>
      setTaskStatusCore(tx, userId, { taskId: task.id, status: "tamamlandi" }),
    );

    const [after] = await db
      .select({ status: tasks.status, completedAt: tasks.completedAt })
      .from(tasks)
      .where(eq(tasks.id, task.id));
    expect(after.status).toBe("tamamlandi");
    expect(after.completedAt).not.toBeNull();
  });

  it("tamamlandi → bekliyor geçişinde completed_at trigger'la null'lanır", async () => {
    if (!dbAvailable) {
      skipMessage("setTaskStatusCore geri alma");
      return;
    }

    const [task] = await db
      .insert(tasks)
      .values({
        userId,
        programDayId: dayId,
        type: "konu_calisma",
        title: "Test görevi",
        status: "bekliyor",
        sortOrder: 1,
      })
      .returning({ id: tasks.id });

    await withRlsDb(userId, (tx) =>
      setTaskStatusCore(tx, userId, { taskId: task.id, status: "tamamlandi" }),
    );
    await withRlsDb(userId, (tx) =>
      setTaskStatusCore(tx, userId, { taskId: task.id, status: "bekliyor" }),
    );

    const [after] = await db
      .select({ status: tasks.status, completedAt: tasks.completedAt })
      .from(tasks)
      .where(eq(tasks.id, task.id));
    expect(after.status).toBe("bekliyor");
    expect(after.completedAt).toBeNull();
  });

  it("iptal geçişinde cancel_note yazılır", async () => {
    if (!dbAvailable) {
      skipMessage("setTaskStatusCore iptal");
      return;
    }

    const [task] = await db
      .insert(tasks)
      .values({
        userId,
        programDayId: dayId,
        type: "konu_calisma",
        title: "Test görevi",
        status: "bekliyor",
        sortOrder: 1,
      })
      .returning({ id: tasks.id });

    await withRlsDb(userId, (tx) =>
      setTaskStatusCore(tx, userId, {
        taskId: task.id,
        status: "iptal",
        cancelNote: "Program değişti.",
      }),
    );

    const [after] = await db
      .select({ status: tasks.status, cancelNote: tasks.cancelNote })
      .from(tasks)
      .where(eq(tasks.id, task.id));
    expect(after.status).toBe("iptal");
    expect(after.cancelNote).toBe("Program değişti.");
  });

  it("başka kullanıcının görevini etkilemez (user_id filtresi)", async () => {
    if (!dbAvailable) {
      skipMessage("setTaskStatusCore izolasyon");
      return;
    }

    const [otherDay] = await db
      .insert(programDays)
      .values({ userId: otherUserId, date: "2031-03-01", dayNumber: 1, phase: "temel" })
      .returning({ id: programDays.id });
    const [otherTask] = await db
      .insert(tasks)
      .values({
        userId: otherUserId,
        programDayId: otherDay.id,
        type: "konu_calisma",
        title: "Başka kullanıcının görevi",
        status: "bekliyor",
        sortOrder: 1,
      })
      .returning({ id: tasks.id });

    // userId (test kullanıcısı) otherTask'ı tamamlamaya çalışır — RLS/where
    // kısıtı yüzünden hiçbir satır etkilenmemeli.
    await withRlsDb(userId, (tx) =>
      setTaskStatusCore(tx, userId, { taskId: otherTask.id, status: "tamamlandi" }),
    );

    const [after] = await db
      .select({ status: tasks.status })
      .from(tasks)
      .where(eq(tasks.id, otherTask.id));
    expect(after.status).toBe("bekliyor");

    await db.delete(tasks).where(eq(tasks.userId, otherUserId));
    await db.delete(programDays).where(eq(programDays.userId, otherUserId));
  });
});
