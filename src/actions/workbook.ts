"use server";

import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import {
  assembleRetrievalSessionCore,
  computeWorkbookCoverageGapCore,
  createWorkbookCardCore,
  deleteWorkbookCardCore,
  updateWorkbookCardCore,
  type AssembledRetrievalItem,
  type CreateWorkbookCardInput,
  type RetrievalWrongAnswerFace,
  type UpdateWorkbookCardInput,
} from "@/application/workbook";
import { createWorkbookCardSchema, updateWorkbookCardSchema } from "@/application/workbook.schema";
import { getTekrarlarData } from "@/app/(app)/tekrarlar/data";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";

export type { CreateWorkbookCardInput, UpdateWorkbookCardInput };

/**
 * Bakım (C5) sonucu — E-1 (yazılmış kart) için `applied`; verilen id bir D-1
 * (yanlış-çıpalı sürrogat) ise `redirect` (çağıran Yanlış Defteri akışına
 * yönlendirilir, `wrong_answers`'a DOKUNULMAZ).
 */
export type WorkbookCardMaintenanceResult =
  | { kind: "applied" }
  | { kind: "redirect"; wrongAnswerId: string };

/**
 * PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — `workbook_cards` Core'da kalır; D-1
 * çözümü / aktif SR maddesi / yanlış-cevap yüzü Progress API'den okunur.
 *
 * NOT: bu action'lar bu commit itibarıyla üründe HİÇBİR UI tarafından
 * çağrılmıyor (unwired workbook v1) — sıfır aktif çağıran.
 */
async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

async function requireToken(): Promise<string> {
  const token = await getAuthenticatedUserToken();
  if (!token) throw new Error("Oturum bulunamadı.");
  return token;
}

export async function createWorkbookCard(
  input: CreateWorkbookCardInput,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createWorkbookCardSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form.", code: "VALIDATION_ERROR" };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await assertWriteRateLimit(userId, "workbook_write");

    const result = await withRlsDb(userId, (tx) => createWorkbookCardCore(tx, userId, parsed.data));
    return { ok: true, data: result };
  } catch (err) {
    return toActionResultError(err, "Kayıt başarısız.", "createWorkbookCard");
  }
}

/** Verilen id bir E-1 kartı değilse: D-1 (redirect) mı yoksa geçersiz mi — Progress API çözer. */
async function resolveMaintenanceMiss(
  token: string,
  id: string,
): Promise<ActionResult<WorkbookCardMaintenanceResult>> {
  const wa = await progressServiceClient.getWrongAnswer(token, id);
  if (wa) return { ok: true, data: { kind: "redirect", wrongAnswerId: id } };
  return { ok: false, error: "Kart bulunamadı." };
}

export async function updateWorkbookCard(
  input: UpdateWorkbookCardInput,
): Promise<ActionResult<WorkbookCardMaintenanceResult>> {
  const parsed = updateWorkbookCardSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form.", code: "VALIDATION_ERROR" };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await assertWriteRateLimit(userId, "workbook_write");

    const { updated } = await withRlsDb(userId, (tx) => updateWorkbookCardCore(tx, userId, parsed.data));
    if (updated) return { ok: true, data: { kind: "applied" } };
    return resolveMaintenanceMiss(await requireToken(), parsed.data.id);
  } catch (err) {
    return toActionResultError(err, "Güncelleme başarısız.", "updateWorkbookCard");
  }
}

export async function deleteWorkbookCard(id: string): Promise<ActionResult<WorkbookCardMaintenanceResult>> {
  try {
    const userId = await getAuthenticatedUserId();
    await assertWriteRateLimit(userId, "workbook_write");

    const { deleted } = await withRlsDb(userId, (tx) => deleteWorkbookCardCore(tx, userId, id));
    if (deleted) return { ok: true, data: { kind: "applied" } };
    return resolveMaintenanceMiss(await requireToken(), id);
  } catch (err) {
    return toActionResultError(err, "Silme başarısız.", "deleteWorkbookCard");
  }
}

export async function getWorkbookCoverageGap(): Promise<ActionResult<string[]>> {
  try {
    const userId = await getAuthenticatedUserId();
    const token = await requireToken();
    const activeTopicIds = await progressServiceClient.getActiveReviewTopicIds(token);
    const result = await withRlsDb(userId, (tx) =>
      computeWorkbookCoverageGapCore(tx, userId, activeTopicIds),
    );
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Hesaplama başarısız.", "getWorkbookCoverageGap") };
  }
}

export async function assembleRetrievalSession(): Promise<ActionResult<AssembledRetrievalItem[]>> {
  try {
    const userId = await getAuthenticatedUserId();
    const token = await requireToken();
    const { queue } = await getTekrarlarData();

    const wrongAnswerIds = [
      ...new Set(
        queue
          .filter((item) => item.refType === "yanlis" && item.wrongAnswerId)
          .map((item) => item.wrongAnswerId as string),
      ),
    ];
    const wrongAnswers = await progressServiceClient.listWrongAnswersByIds(token, wrongAnswerIds);
    const facesById = new Map<string, RetrievalWrongAnswerFace>(
      wrongAnswers.map((wa) => [
        wa.id,
        {
          mistakeReason: wa.mistakeReason,
          correctReasoning: wa.correctReasoning,
          status: wa.status === "cozuldu" ? "cozuldu" : "acik",
        },
      ]),
    );

    const result = await withRlsDb(userId, (tx) =>
      assembleRetrievalSessionCore(tx, userId, queue, facesById),
    );
    return { ok: true, data: result };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Oturum hazırlanamadı.", "assembleRetrievalSession") };
  }
}
