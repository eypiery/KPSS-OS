"use server";

import { createSupabaseServerClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { deleteAccountCore } from "@/application/account";
import type { ActionResult } from "./study-sessions";
import { assertWriteRateLimit, toActionResultError } from "@/lib/rate-limit";

async function getAuthenticatedUserId(): Promise<string> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * Phase 1 Exit Gate #1 — kendi hesabını kalıcı olarak silme. Silinecek
 * kullanıcı YALNIZCA sunucu tarafında çözümlenen oturumdan gelir; bu action
 * hiçbir zaman client'tan bir hedef id kabul etmez (imza parametresiz —
 * arbitrary `deleteAccount(targetUserId)` yapısal olarak imkânsız).
 *
 * Silme mekaniği `@/application/account`'ın `deleteAccountCore`'unda (bkz. o
 * dosyanın yorumu — DB cascade sorumluluğu, manuel tablo DELETE'i yok).
 */
export async function deleteAccount(): Promise<ActionResult<null>> {
  try {
    const userId = await getAuthenticatedUserId();
    await assertWriteRateLimit(userId, "account_mutation");
    await deleteAccountCore(userId);

    // Silme başarılı — yerel session/cookie'yi temizle. Bu adım başarısız
    // olsa BİLE genel sonuç "başarılı" kalır (auth.users satırı zaten gitti,
    // geri dönüşü yok); bir sonraki middleware/RSC turu geçersiz oturumu
    // zaten reddedecektir (bkz. lib/supabase/middleware.ts).
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut().catch((signOutErr) => {
      console.error("[account] silme sonrası signOut başarısız (silme yine de başarılı)", {
        userId,
        error: signOutErr instanceof Error ? signOutErr.message : String(signOutErr),
      });
    });

    return { ok: true, data: null };
  } catch (err) {
    return toActionResultError(err, "Hesap silinemedi.", "deleteAccount");
  }
}
