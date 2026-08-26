"use server";

import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { toSafeError } from "@/application/safe-error";
import { createSocialReportCore } from "@/application/social/reports";
import { MAX_REPORT_DETAILS_LENGTH, REPORT_REASONS, REPORT_TARGET_TYPES } from "@/domain/social/reports";
import type { ActionResult } from "@/actions/study-sessions";

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

const reportSchema = z.object({
  targetType: z.enum(REPORT_TARGET_TYPES),
  targetId: z.string().uuid("Geçersiz hedef."),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(MAX_REPORT_DETAILS_LENGTH).optional(),
});
export type ReportSocialContentInput = z.infer<typeof reportSchema>;

/**
 * §8/§4 — `reporterUserId` HER ZAMAN oturumdan (actor identity server-
 * derived, `bookmarkPost`in AYNI ilkesi) — istemci başka bir kullanıcı
 * adına bildirim OLUŞTURAMAZ. Dönüş kasıtlı olarak minimal (§6 "prefer no
 * general authenticated SELECT access" ruhu): yalnızca yeni/var olan aktif
 * raporun `id`si — durum, inceleme zamanı, moderatör kimliği gibi hiçbir
 * moderasyon alanı istemciye SIZDIRILMAZ.
 */
export async function reportSocialContent(input: ReportSocialContentInput): Promise<ActionResult<{ id: string }>> {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz bildirim." };

  try {
    const userId = await getAuthenticatedUserId();
    const report = await withRlsDb(userId, (tx) =>
      createSocialReportCore(tx, userId, {
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        reason: parsed.data.reason,
        details: parsed.data.details ?? null,
      }),
    );
    return { ok: true, data: { id: report.id } };
  } catch (err) {
    return { ok: false, error: toSafeError(err, "Bildirim gönderilemedi.", "reportSocialContent") };
  }
}
