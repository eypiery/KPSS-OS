"use server";

import { revalidatePath } from "next/cache";
import type { CausalWriteToken } from "@kpss/contracts";
import { recordCausalWrite } from "@/lib/causal-highwater";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { insightIdSchema, type InsightIdInput } from "@/application/insights";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import type { ActionResult } from "./study-sessions";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";

async function requireUserAndToken(): Promise<{ userId: string; token: string }> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  const token = await getAuthenticatedUserToken();
  if (!token) throw new Error("Oturum bulunamadı.");
  return { userId: user.id, token };
}

/**
 * INSIGHTS-CUTOVER-A — içgörü yaşam döngüsü mutasyonları standalone Analytics
 * servisi üzerinden yürütülür (Core `insights` yazımı YOK, Core fallback YOK).
 */
export async function markInsightRead(input: InsightIdInput): Promise<ActionResult<null>> {
  const parsed = insightIdSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek.", code: "VALIDATION_ERROR" };
  }

  try {
    const { userId, token } = await requireUserAndToken();
    await assertWriteRateLimit(userId, "study_progress_write");

    let causal: CausalWriteToken | undefined;
    const ok = await analyticsServiceClient.markInsightRead(token, parsed.data.id, (position) => {
      causal = position;
    });
    if (!ok) return { ok: false, error: "İçgörü bulunamadı." };
    // W4-R — the session's causal highwater (never blocks: the command already committed).
    await recordCausalWrite(userId, causal);

    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "İşlem başarısız.", "markInsightRead");
  }
}

export async function archiveInsight(input: InsightIdInput): Promise<ActionResult<null>> {
  const parsed = insightIdSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek.", code: "VALIDATION_ERROR" };
  }

  try {
    const { userId, token } = await requireUserAndToken();
    await assertWriteRateLimit(userId, "study_progress_write");

    let causal: CausalWriteToken | undefined;
    const ok = await analyticsServiceClient.archiveInsight(token, parsed.data.id, (position) => {
      causal = position;
    });
    if (!ok) return { ok: false, error: "İçgörü bulunamadı." };
    await recordCausalWrite(userId, causal);

    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "İşlem başarısız.", "archiveInsight");
  }
}
