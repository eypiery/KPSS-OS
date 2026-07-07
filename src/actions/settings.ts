"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
import { settings, subjects } from "@/db/schema";
import type { ActionResult } from "./study-sessions";

async function getAuthenticatedUserId(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * Bölüm 6.13 — Ayarlar kapsamı: sınav tarihi, hedef net (toplam + ders
 * bazlı), ders sınav ağırlıkları (V3 — `subjects.exam_question_count`),
 * SR günlük tavanı, SR borç eşiği, tema. ("Günlük soru hedefi varsayılanları"
 * kullanıcı onayıyla kapsam dışı bırakıldı — şemada karşılığı yok, bkz. S4-C
 * Completion Report.) DB check kısıtlarıyla birebir aynı sınırlar (Bölüm
 * 10.1/10.2): `dailyReviewCap` 10–100, `srDebtThreshold` ≥ 0,
 * `examQuestionCount` > 0.
 */
const updateSettingsSchema = z.object({
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Geçerli bir tarih girin."),
  targetNetTotal: z.coerce.number().min(0).max(120),
  targetNets: z.record(z.string().uuid(), z.coerce.number().min(0).max(120)),
  dailyReviewCap: z.coerce.number().int().min(10).max(100),
  srDebtThreshold: z.coerce.number().int().min(0),
  theme: z.enum(["dark", "light"]),
  subjectWeights: z.array(
    z.object({ subjectId: z.string().uuid(), examQuestionCount: z.coerce.number().int().min(1) }),
  ),
});

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;

export async function updateSettingsCore(
  tx: RlsTx,
  userId: string,
  data: UpdateSettingsInput,
): Promise<void> {
  // `target_nets` jsonb'i string-formatlı sayılar saklar (ör. "13.50") —
  // mevcut tüketicide (denemeler/[id]/analiz/data.ts) zaten kurulu format.
  const targetNets: Record<string, string> = {};
  for (const [subjectId, net] of Object.entries(data.targetNets)) {
    targetNets[subjectId] = net.toFixed(2);
  }

  await tx
    .update(settings)
    .set({
      examDate: data.examDate,
      targetNetTotal: data.targetNetTotal.toFixed(2),
      targetNets,
      dailyReviewCap: data.dailyReviewCap,
      srDebtThreshold: data.srDebtThreshold,
      theme: data.theme,
    })
    .where(eq(settings.userId, userId));

  for (const weight of data.subjectWeights) {
    await tx
      .update(subjects)
      .set({ examQuestionCount: weight.examQuestionCount })
      .where(and(eq(subjects.id, weight.subjectId), eq(subjects.userId, userId)));
  }
}

export async function updateSettings(input: UpdateSettingsInput): Promise<ActionResult<null>> {
  const parsed = updateSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  try {
    const userId = await getAuthenticatedUserId();
    await withRlsDb(userId, (tx) => updateSettingsCore(tx, userId, parsed.data));

    revalidatePath("/ayarlar");
    // `theme` artık kök `layout.tsx`te okunuyor — tüm route'larda güncel
    // sınıfın yansıması için "page" değil "layout" tipiyle geçersiz kılınır
    // (bkz. `data-import.ts`teki aynı desen).
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Güncelleme başarısız." };
  }
}

/**
 * Bölüm 6.13 "Şifre değiştirme" — DB tablosu içermez, doğrudan Supabase
 * Auth API'si (`giris/actions.ts`teki signIn/signOut ile aynı istemci
 * deseni). Oturum çerezinden çözümlenen kullanıcı kendi parolasını değiştirir.
 */
const changePasswordSchema = z.object({
  newPassword: z.string().min(8, "Parola en az 8 karakter olmalı."),
});

export async function changePassword(input: { newPassword: string }): Promise<ActionResult<null>> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz parola." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error("Oturum bulunamadı.");

    const { error } = await supabase.auth.updateUser({ password: parsed.data.newPassword });
    if (error) throw new Error(error.message);

    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Parola değiştirme başarısız." };
  }
}
