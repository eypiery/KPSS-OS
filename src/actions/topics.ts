"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CANONICAL_TOPICS } from "@kpss/curriculum";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import type { ActionResult } from "./study-sessions";
import { toSafeError } from "@/application/safe-error";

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
    return { ok: false, error: "Geçersiz istek." };
  }

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı." };

    const res = await progressServiceClient.setTopicCompleted(token, parsed.data.topicId);
    if (!res) return { ok: false, error: "İlerleme servisine ulaşılamadı." };

    revalidatePath("/analiz/konular");
    revalidatePath(`/analiz/konular/${parsed.data.topicId}`);
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "İşlem başarısız.", "setTopicCompleted") };
  }
}
