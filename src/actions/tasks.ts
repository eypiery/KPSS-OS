"use server";

import { revalidatePath } from "next/cache";
import { causalWriteOf } from "@kpss/contracts";
import { recordCausalWrite } from "@/lib/causal-highwater";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { setTaskStatusSchema, type SetTaskStatusInput } from "@/application/task-schemas";
import type { ActionResult } from "./study-sessions";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";

export type { SetTaskStatusInput };

/**
 * PLANNER-CUTOVER-A: task status transitions are routed through the Standalone
 * Planner API (Planner DB authority). This file is a thin server-action adapter.
 */
export async function setTaskStatus(input: SetTaskStatusInput): Promise<ActionResult<null>> {
  const parsed = setTaskStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz istek.", code: "VALIDATION_ERROR" };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "study_progress_write");

    const body =
      parsed.data.status === "iptal"
        ? { status: "iptal" as const, cancelNote: parsed.data.cancelNote }
        : { status: parsed.data.status };

    const updated = await plannerServiceClient.setTaskStatus(token, parsed.data.taskId, body);
    // W4-R — the session's causal highwater (never blocks: the command already committed).
    await recordCausalWrite(user.id, causalWriteOf(updated));

    revalidatePath("/gunluk");
    revalidatePath("/program");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Durum güncellenemedi.", "setTaskStatus");
  }
}
