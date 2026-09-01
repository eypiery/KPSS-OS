"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { changePasswordSchema, type ChangePasswordFormValues } from "@/lib/auth/password-policy";
import { updateSettingsSchema, type UpdateSettingsInput } from "@/application/settings";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import type { ActionResult } from "./study-sessions";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";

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
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form.", code: "VALIDATION_ERROR" };
  }

  try {
    const userId = await getAuthenticatedUserId();
    const token = await getAuthenticatedUserToken();
    if (!token) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(userId, "settings_write");

    const updated = await settingsServiceClient.updateSettings(token, parsed.data);
    if (!updated) throw new Error("Ayarlar güncellenemedi.");

    revalidatePath("/ayarlar");
    // `theme` artık kök `layout.tsx`te okunuyor — tüm route'larda güncel
    // sınıfın yansıması için "page" değil "layout" tipiyle geçersiz kılınır
    // (bkz. `data-import.ts`teki aynı desen).
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Güncelleme başarısız.", "updateSettings");
  }
}

/**
 * Bölüm 6.13 "Şifre değiştirme" — DB tablosu içermez, doğrudan Supabase
 * Auth API'si (`giris/actions.ts`teki signIn/signOut ile aynı istemci
 * deseni). Oturum çerezinden çözümlenen kullanıcı kendi parolasını
 * değiştirir. Business/DB logic içermediğinden application katmanına
 * taşınacak bir `*Core` fonksiyonu yoktur — bu, saf adapter kodudur.
 *
 * Red Team Wave 1 — C-05: iki ayrı düzeltme, aynı fonksiyonda:
 *   1) Tek doğruluk kaynağı — `lib/auth/password-policy.ts`teki `passwordSchema`
 *      (min 10, büyük/küçük/rakam/sembol, `signUpSchema` ile AYNI şema)
 *      yeniden kullanılır; eskiden burada ayrı, daha zayıf bir `min(8)`
 *      şeması vardı — çalınmış bir oturum, hesabı `aaaaaaaa` gibi bir
 *      parolayla kalıcı olarak devralabiliyordu.
 *   2) Re-auth — hassas bir işlem olduğundan, `updateUser` çağrılmadan ÖNCE
 *      kullanıcının MEVCUT parolası `signInWithPassword` ile doğrulanır
 *      (aynı çerez-bağlamlı client, kendi oturumunun e-postasıyla — hedef
 *      e-posta/userId asla istekten alınmaz). Bu, Supabase Auth SDK'sının
 *      "mevcut kimlik bilgisini doğrula" için desteklediği standart mekanizma
 *      (`reauthenticate()` — ayrı bir OTP nonce e-postası gönderen, bu
 *      formun `currentPassword` alanına UYMAYAN farklı bir akış — burada
 *      KULLANILMADI, uydurulmadı).
 * Başarılı değişiklik sonrası `signOut({ scope: "others" })` ile TÜM diğer
 * oturumlar iptal edilir (mevcut oturum, kullanıcı zaten kimliğini az önce
 * kanıtladığı için canlı kalır) — bkz. aşağıdaki fonksiyon-içi not.
 *
 * `changePasswordSchema` bu dosyada DEĞİL, `lib/auth/password-policy.ts`te
 * yaşar — bu dosyanın `"use server"` direktifi yalnızca async fonksiyon
 * export edilmesine izin verir (bkz. o dosyanın üst yorumu).
 */
export type { ChangePasswordFormValues };

/** `updateUser`in dönebileceği hata kodlarını ham metin sızdırmadan güvenli, sabit mesajlara eşler (Wave 2 C-08 ile repo genelinde `toSafeError` deseni kuruldu; bu fonksiyon Auth'a ÖZGÜ kod→mesaj eşlemesi olduğu için korunur). */
function safeChangePasswordErrorMessage(code: string | null | undefined): string {
  switch (code) {
    case "weak_password":
      return "Parolanız yeterince güçlü değil. Daha uzun ve karışık bir parola deneyin.";
    case "same_password":
      return "Yeni parola mevcut parolanızla aynı olamaz.";
    case "over_request_rate_limit":
      return "Çok fazla deneme yapıldı. Lütfen birkaç dakika sonra tekrar deneyin.";
    default:
      return "Parola değiştirilemedi.";
  }
}

export async function changePassword(input: ChangePasswordFormValues): Promise<ActionResult<null>> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz parola.", code: "VALIDATION_ERROR" };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.email) return { ok: false, error: "Oturum bulunamadı.", code: "AUTH_ERROR" };

    await assertWriteRateLimit(user.id, "auth_attempt");

    // Re-auth — hedef e-posta HER ZAMAN oturumun kendisinden gelir, istekten
    // asla kabul edilmez (bkz. dosya-üstü not). Başarısızlık jenerik bir
    // mesajla döner — mevcut parolanın yanlış mı yoksa başka bir durumun mu
    // sebep olduğu ayırt ettirilmez (anti-enumeration).
    const { error: reauthError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: parsed.data.currentPassword,
    });
    if (reauthError) {
      return { ok: false, error: "Mevcut parola doğrulanamadı." };
    }

    const { error: updateError } = await supabase.auth.updateUser({ password: parsed.data.newPassword });
    if (updateError) {
      return { ok: false, error: safeChangePasswordErrorMessage(updateError.code) };
    }

    // Diğer tüm oturumlar iptal edilir — `scope: "others"` mevcut oturumu
    // (kullanıcı kimliğini az önce currentPassword ile kanıtladı) CANLI
    // bırakır, yalnızca başka cihaz/tarayıcılardaki eski parolayla açık
    // kalmış session'ları/refresh token'ları geçersiz kılar. Bu adım
    // BAŞARISIZ olsa bile parola değişikliğinin kendisi geri alınmaz —
    // en kötü durumda diğer oturumlar bir sonraki token yenilemesine kadar
    // (mevcut kısa ömürlü access-token penceresi) açık kalır.
    await supabase.auth.signOut({ scope: "others" }).catch((signOutErr) => {
      console.error("[settings] parola değişikliği sonrası diğer oturumları kapatma başarısız", {
        error: signOutErr instanceof Error ? signOutErr.message : String(signOutErr),
      });
    });

    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Parola değiştirme başarısız.", "changePassword");
  }
}
