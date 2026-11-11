"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { CausalWriteToken } from "@kpss/contracts";
import { CANONICAL_TOPICS } from "@kpss/curriculum";
import { recordCausalWrite } from "@/lib/causal-highwater";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import type { ActionResult } from "./study-sessions";

// CURRICULUM-IDENTITY-NORMALIZE-A: topic identity is the canonical @kpss/curriculum
// topic key (globally unique across subjects), never a Core `topics.id` UUID.
const CANONICAL_TOPIC_KEY_SET = new Set<string>(CANONICAL_TOPICS.map((t) => t.key));
const setTopicCompletedSchema = z.object({
  topicId: z.string().refine((v) => CANONICAL_TOPIC_KEY_SET.has(v), "Geçersiz konu."),
});

/**
 * PROGRESS-CUTOVER-A: Topic completion traffic routed through Standalone Progress API.
 * Uses verified JWT sub for actor identity.
 */
export async function setTopicCompleted(
  input: z.infer<typeof setTopicCompletedSchema>,
): Promise<ActionResult<null>> {
  const parsed = setTopicCompletedSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Geçersiz istek.", code: "VALIDATION_ERROR" };
  }

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "study_progress_write");

    // W4-R — a completion that created the topic's review item reports its causal position; it joins the session's
    // highwater (never blocks: the command already committed). An already active item reports nothing.
    let causal: CausalWriteToken | undefined;
    const res = await progressServiceClient.setTopicCompleted(token, parsed.data.topicId, (position) => {
      causal = position;
    });
    if (!res) return { ok: false, error: "İlerleme servisine ulaşılamadı." };
    await recordCausalWrite(user.id, causal);

    revalidatePath("/analiz/konular");
    revalidatePath(`/analiz/konular/${parsed.data.topicId}`);
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "İşlem başarısız.", "setTopicCompleted");
  }
}
