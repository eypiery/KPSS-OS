"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import { programDays, tasks } from "@/db/schema";
import { shouldMoveForRestDay } from "@/domain/carryover";
import type { ActionResult } from "./study-sessions";

const declareRestDaySchema = z.object({ programDayId: z.string().uuid("Geçersiz gün kimliği.") });

/**
 * Çekirdek mantık — auth çözümlemesinden ayrı (bkz. study-sessions.ts'teki
 * aynı desen); entegrasyon testleri bunu doğrudan `withRlsDb` ile çağırır.
 */
export async function declareRestDayCore(
  tx: RlsTx,
  userId: string,
  programDayId: string,
): Promise<void> {
  const [day] = await tx
    .select({
      id: programDays.id,
      dayNumber: programDays.dayNumber,
      isRestDay: programDays.isRestDay,
    })
    .from(programDays)
    .where(and(eq(programDays.id, programDayId), eq(programDays.userId, userId)));
  if (!day) throw new Error("Program günü bulunamadı.");
  if (day.isRestDay) throw new Error("Bu gün zaten dinlenme günü olarak ilan edilmiş.");

  const [nextDay] = await tx
    .select({ id: programDays.id })
    .from(programDays)
    .where(and(eq(programDays.userId, userId), eq(programDays.dayNumber, day.dayNumber + 1)));
  if (!nextDay) throw new Error("Ertesi gün program takviminde bulunamadı.");

  await tx.update(programDays).set({ isRestDay: true }).where(eq(programDays.id, day.id));

  const pendingTasks = await tx
    .select({
      id: tasks.id,
      subjectId: tasks.subjectId,
      topicId: tasks.topicId,
      type: tasks.type,
      title: tasks.title,
      targetQuestions: tasks.targetQuestions,
      status: tasks.status,
      sortOrder: tasks.sortOrder,
    })
    .from(tasks)
    .where(and(eq(tasks.programDayId, day.id), eq(tasks.userId, userId)));

  const toMove = pendingTasks.filter((t) => shouldMoveForRestDay(t.status));

  if (toMove.length > 0) {
    await tx.insert(tasks).values(
      toMove.map((t) => ({
        userId,
        programDayId: nextDay.id,
        subjectId: t.subjectId,
        topicId: t.topicId,
        type: t.type,
        title: t.title,
        targetQuestions: t.targetQuestions,
        status: "bekliyor" as const,
        carriedFromTaskId: t.id,
        carryCount: 0,
        sortOrder: t.sortOrder,
      })),
    );

    // N ayrı UPDATE yerine tek toplu UPDATE (Bölüm 23.2) — her ayrı sorgu bir
    // ağ round-trip'i demek; taşınan görev sayısı ne olursa olsun tek turda biter.
    await tx
      .update(tasks)
      .set({ status: "devredildi" })
      .where(
        inArray(
          tasks.id,
          toMove.map((t) => t.id),
        ),
      );
  }
}

/**
 * Bölüm 6.3/6.6, RT2-13/21 — Dinlenme günü ilanı (Must): seçili günün
 * bekleyen görevleri, devir tavanına (carry_count ≤ 2) ÇARPMADAN ertesi
 * güne toplu taşınır; gün `is_rest_day=true` olur (nötr gün — disiplin
 * hesaplanmaz, seri kırılmaz). Devir tekilliği kısıtı (tasks_carry_uniqueness)
 * burada da geçerlidir; her orijinal görev yalnızca bir kez taşınabildiğinden
 * (status='bekliyor' filtresi) doğal olarak çift-koşuya karşı güvenlidir.
 */
export async function declareRestDay(
  input: z.infer<typeof declareRestDaySchema>,
): Promise<ActionResult<null>> {
  const parsed = declareRestDaySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek." };
  }

  try {
    const user = await getAuthenticatedUser();
    if (!user) throw new Error("Oturum bulunamadı.");

    await withRlsDb(user.id, (tx) => declareRestDayCore(tx, user.id, parsed.data.programDayId));

    revalidatePath("/program");
    revalidatePath("/gunluk");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Dinlenme günü ilan edilemedi." };
  }
}
