"use server";

import { z } from "zod";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";
import { socialServiceClient } from "@/lib/api-edge/social-client";
import { MAX_REPORT_DETAILS_LENGTH, REPORT_REASONS, REPORT_TARGET_TYPES } from "@/domain/social/reports";
import type { ActionResult } from "@/actions/study-sessions";

const reportSchema = z.object({
  targetType: z.enum(REPORT_TARGET_TYPES),
  targetId: z.string().uuid("Geçersiz hedef."),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(MAX_REPORT_DETAILS_LENGTH).optional(),
});
export type ReportSocialContentInput = z.infer<typeof reportSchema>;

export async function reportSocialContent(input: ReportSocialContentInput): Promise<ActionResult<{ id: string }>> {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz bildirim.", code: "VALIDATION_ERROR" };

  try {
    const user = await getAuthenticatedUser();
    const token = await getAuthenticatedUserToken();
    if (!user || !token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "social_report");

    const res = await socialServiceClient.reportContent(token, {
      targetType: parsed.data.targetType,
      targetId: parsed.data.targetId,
      reason: parsed.data.reason,
      description: parsed.data.details,
    });

    if (!res.success) return { ok: false, error: "Bildirim gönderilemedi." };
    return { ok: true, data: { id: res.reportId ?? "reported" } };
  } catch (err) {
    return toActionResultError(err, "Bildirim gönderilemedi.", "reportSocialContent");
  }
}
