"use server";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import {
  assembleRetrievalSessionCore,
  computeWorkbookCoverageGapCore,
  createWorkbookCardCore,
  deleteWorkbookCardCore,
  updateWorkbookCardCore,
  type AssembledRetrievalItem,
  type CreateWorkbookCardInput,
  type UpdateWorkbookCardInput,
  type WorkbookCardMaintenanceResult,
} from "@/application/workbook";
import { createWorkbookCardSchema, updateWorkbookCardSchema } from "@/application/workbook.schema";
import { getTekrarlarData } from "@/app/(app)/tekrarlar/data";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

export type { CreateWorkbookCardInput, UpdateWorkbookCardInput };

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * P1-A: iş mantığı `@/application/workbook`'a taşındı — bu dosya artık
 * yalnızca adapter'dır. `getTekrarlarData()` (RSC veri okuma ağacına ait)
 * çağrısı burada kalır; `assembleRetrievalSessionCore`'a yalnızca sonucu
 * (`queue`) açık bir parametre olarak geçirir.
 */
export async function createWorkbookCard(
  input: CreateWorkbookCardInput,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createWorkbookCardSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const result = await withRlsDb(userId, (tx) => createWorkbookCardCore(tx, userId, parsed.data));
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Kayıt başarısız.", "createWorkbookCard") };
  }
}

export async function updateWorkbookCard(
  input: UpdateWorkbookCardInput,
): Promise<ActionResult<WorkbookCardMaintenanceResult>> {
  const parsed = updateWorkbookCardSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const result = await withRlsDb(userId, (tx) => updateWorkbookCardCore(tx, userId, parsed.data));
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Güncelleme başarısız.", "updateWorkbookCard") };
  }
}

export async function deleteWorkbookCard(id: string): Promise<ActionResult<WorkbookCardMaintenanceResult>> {
  try {
    const userId = await getAuthenticatedUserId();
    const result = await withRlsDb(userId, (tx) => deleteWorkbookCardCore(tx, userId, id));
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Silme başarısız.", "deleteWorkbookCard") };
  }
}

export async function getWorkbookCoverageGap(): Promise<ActionResult<string[]>> {
  try {
    const userId = await getAuthenticatedUserId();
    const result = await withRlsDb(userId, (tx) => computeWorkbookCoverageGapCore(tx, userId));
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Hesaplama başarısız.", "getWorkbookCoverageGap") };
  }
}

export async function assembleRetrievalSession(): Promise<ActionResult<AssembledRetrievalItem[]>> {
  try {
    const userId = await getAuthenticatedUserId();
    const { queue } = await getTekrarlarData();
    const result = await withRlsDb(userId, (tx) => assembleRetrievalSessionCore(tx, userId, queue));
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Oturum hazırlanamadı.", "assembleRetrievalSession") };
  }
}
