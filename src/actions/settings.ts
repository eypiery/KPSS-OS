"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { updateSettingsCore, updateSettingsSchema, type UpdateSettingsInput } from "@/application/settings";
import type { ActionResult } from "./study-sessions";

export type { UpdateSettingsInput };

async function getAuthenticatedUserId(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * P1-A: iş mantığı `@/application/settings`'e taşındı — bu dosya artık
 * yalnızca adapter'dır.
 */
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
 * deseni). Oturum çerezinden çözümlenen kullanıcı kendi parolasını
 * değiştirir. Business/DB logic içermediğinden application katmanına
 * taşınacak bir `*Core` fonksiyonu yoktur — bu, saf adapter kodudur.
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
