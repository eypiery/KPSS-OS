import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { programDays, tasks } from "@/db/schema/legacy";
import { declareRestDayCore } from "@/application/program";
import { createTestAuthUser, deleteTestAuthUser, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * Bölüm 6.3/6.6, RT2-13/21 — "Dinlenme günü ilan edilebiliyor ve nötr gün
 * olarak işaretleniyor" (S1 Sprint tamamlanma kriteri). Bekleyen görevler
 * tavan-muaf (carry_count'a bakılmaksızın) ertesi güne taşınır; zaten
 * tamamlanmış bir görev YERİNDE kalır.
 */
let userId: string;
// `otherUserId` hiçbir tabloya yazılmaz — yalnızca RLS-actor olarak
// (reddedilmesi beklenen denemelerde) kullanılır; gerçek auth.users
// satırı gerekmez.
const otherUserId = randomUUID();
let dbAvailable = false;
let dayOneId: string;
let dayTwoId: string;
let pendingTaskA: string;
let pendingTaskB: string;
let completedTaskId: string;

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

  const [dayOne] = await db
    .insert(programDays)
    .values({ userId, date: "2031-02-01", dayNumber: 1, phase: "temel" })
    .returning({ id: programDays.id });
  dayOneId = dayOne.id;

  const [dayTwo] = await db
    .insert(programDays)
    .values({ userId, date: "2031-02-02", dayNumber: 2, phase: "temel" })
    .returning({ id: programDays.id });
  dayTwoId = dayTwo.id;

  const inserted = await db
    .insert(tasks)
    .values([
      { userId, programDayId: dayOneId, type: "tekrar", title: "Bekleyen A", sortOrder: 1 },
      { userId, programDayId: dayOneId, type: "tekrar", title: "Bekleyen B", sortOrder: 2 },
      {
        userId,
        programDayId: dayOneId,
        type: "tekrar",
        title: "Tamamlanmış",
        status: "tamamlandi",
        sortOrder: 3,
      },
    ])
    .returning({ id: tasks.id, title: tasks.title });

  pendingTaskA = inserted.find((t) => t.title === "Bekleyen A")!.id;
  pendingTaskB = inserted.find((t) => t.title === "Bekleyen B")!.id;
  completedTaskId = inserted.find((t) => t.title === "Tamamlanmış")!.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(tasks).where(eq(tasks.userId, userId));
  await db.delete(programDays).where(eq(programDays.userId, userId));
  await db.delete(tasks).where(eq(tasks.userId, otherUserId));
  await db.delete(programDays).where(eq(programDays.userId, otherUserId));
});

describe("declareRestDayCore", () => {
  it("bekleyen görevleri tavan-muaf ertesi güne taşır; tamamlanmış görev yerinde kalır", async () => {
    if (!dbAvailable) {
      skipMessage("declareRestDayCore");
      return;
    }

    await withRlsDb(userId, (tx) => declareRestDayCore(tx, userId, dayOneId));

    const [day] = await db.select({ isRestDay: programDays.isRestDay }).from(programDays).where(eq(programDays.id, dayOneId));
    expect(day.isRestDay).toBe(true);

    const [a] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, pendingTaskA));
    const [b] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, pendingTaskB));
    expect(a.status).toBe("devredildi");
    expect(b.status).toBe("devredildi");

    const [completed] = await db
      .select({ status: tasks.status, programDayId: tasks.programDayId })
      .from(tasks)
      .where(eq(tasks.id, completedTaskId));
    expect(completed.status).toBe("tamamlandi");
    expect(completed.programDayId).toBe(dayOneId); // taşınmadı, yerinde kaldı

    const movedTasks = await db
      .select({ title: tasks.title, carriedFromTaskId: tasks.carriedFromTaskId, carryCount: tasks.carryCount, status: tasks.status })
      .from(tasks)
      .where(eq(tasks.programDayId, dayTwoId));
    expect(movedTasks).toHaveLength(2);
    for (const t of movedTasks) {
      expect(t.status).toBe("bekliyor");
      expect(t.carryCount).toBe(0);
      expect(t.carriedFromTaskId).not.toBeNull();
    }
  });

  it("zaten dinlenme günü ilan edilmiş bir günü tekrar ilan etmeye izin vermez", async () => {
    if (!dbAvailable) {
      skipMessage("declareRestDayCore idempotency guard");
      return;
    }

    await withRlsDb(userId, (tx) => declareRestDayCore(tx, userId, dayOneId));

    await expect(withRlsDb(userId, (tx) => declareRestDayCore(tx, userId, dayOneId))).rejects.toThrow();
  });
});

describe("cross-user izolasyon — Phase1_Multiuser_Migration_Plan.md §10", () => {
  it("B, A'nın program_day'ini dinlenme günü ilan edemez (RLS + userId filtresi); A'nın günü/görevleri değişmez", async () => {
    if (!dbAvailable) {
      skipMessage("declareRestDayCore — cross-user reddi");
      return;
    }

    await expect(withRlsDb(otherUserId, (tx) => declareRestDayCore(tx, otherUserId, dayOneId))).rejects.toThrow();

    const [day] = await db.select({ isRestDay: programDays.isRestDay }).from(programDays).where(eq(programDays.id, dayOneId));
    expect(day.isRestDay).toBe(false);

    const [a] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, pendingTaskA));
    expect(a.status).toBe("bekliyor");
  });

  it("B, A'nın program_days/tasks satırlarını RLS altında hiç göremez", async () => {
    if (!dbAvailable) {
      skipMessage("program_days/tasks — cross-user SELECT izolasyonu");
      return;
    }

    const bDays = await withRlsDb(otherUserId, (tx) => tx.select().from(programDays).where(eq(programDays.userId, userId)));
    expect(bDays).toHaveLength(0);

    const bTasks = await withRlsDb(otherUserId, (tx) => tx.select().from(tasks).where(eq(tasks.userId, userId)));
    expect(bTasks).toHaveLength(0);
  });
});
