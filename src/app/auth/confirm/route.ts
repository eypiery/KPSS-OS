import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { ensureProgramProvisioned } from "@/application/program-provisioning";
import { buildConfirmRedirectUrl, resolveConfirmOutcome } from "./confirm-outcome";

/**
 * P1-Eb — resmi Supabase SSR deseni (search_docs ile doğrulanmış,
 * `supabase.com/docs/guides/auth/passwords` "PKCE flow" bölümü):
 * `token_hash`+`type` → `verifyOtp`. Bu route çalışabilmesi için Supabase
 * Dashboard'daki "Confirm signup" e-posta şablonunun `{{ .ConfirmationURL }}`
 * yerine `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
 * kullanacak şekilde değiştirilmesi GEREKİR — bu bir ops adımı, bu turda
 * YAPILMADI (bkz. final rapor "Supabase Config Still Required").
 *
 * PRIMARY provisioning burada, `verifyOtp` başarılı olduğu AYNI istek
 * içinde, senkron çalışır — kullanıcı hiç `(app)` AppLayout'a düşmeden önce
 * tamamlanır (bkz. `application/program-provisioning.ts` P1-F First-Render
 * Ordering invariant'ı; AppLayout'taki `ensureProgramProvisionedIfNeeded()`
 * yalnızca RECOVERY/güvenlik ağı olarak kalır, iki çağrı noktası çekirdeğin
 * idempotent olması sayesinde asla çakışmaz).
 *
 * `SUPPORTED_TYPE` — bu route ŞU AN yalnızca signup e-posta doğrulaması
 * içindir. `type` query parametresi körü körüne `EmailOtpType`'a cast
 * edilip `verifyOtp`'ye geçirilmez — yalnızca `"email"` kabul edilir;
 * `signup`/`recovery`/`magiclink`/`invite`/`email_change` veya bilinmeyen
 * bir değer `verifyOtp` hiç ÇAĞRILMADAN invalid confirmation olarak ele
 * alınır. Route ileride başka OTP flow'ları için kullanılacaksa bu allowlist
 * BİLİNÇLİ olarak genişletilir.
 *
 * Dallanma/redirect kararı `./confirm-outcome.ts`'e taşınmıştır (saf, unit
 * test edilebilir — bkz. o dosyanın üst yorumu: bu route'un kendisi
 * `cookies()` bağımlılığı yüzünden Vitest'te doğrudan çağrılamaz).
 */
const SUPPORTED_TYPE = "email";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const hasSupportedRequestShape = !!token_hash && type === SUPPORTED_TYPE;

  let verifyFailed = true;
  let provisioningFailed = false;

  if (hasSupportedRequestShape) {
    const supabase = await createSupabaseServerClient();
    const { error, data } = await supabase.auth.verifyOtp({ type: SUPPORTED_TYPE, token_hash: token_hash! });
    verifyFailed = !!error || !data.user;

    if (!verifyFailed) {
      const userId = data.user!.id;
      try {
        await withRlsDb(userId, (tx) => ensureProgramProvisioned(tx, userId));
      } catch (provisioningError) {
        // Kullanıcıyı/profili/session'ı ASLA silme, ASLA bozma — hatayı
        // sessizce yut, yapılandırılmış logla. AppLayout'taki RECOVERY
        // (`ensureProgramProvisionedIfNeeded`) bir sonraki render'da tekrar
        // dener (çekirdek idempotent).
        provisioningFailed = true;
        console.error(
          "[auth/confirm] primary provisioning başarısız — recovery bir sonraki render'da tekrar deneyecek",
          { userId, error: provisioningError instanceof Error ? provisioningError.message : String(provisioningError) },
        );
      }
    }
  }

  const outcome = resolveConfirmOutcome({ hasSupportedRequestShape, verifyFailed, provisioningFailed });
  const redirectUrl = buildConfirmRedirectUrl(request.nextUrl, outcome);
  return NextResponse.redirect(redirectUrl);
}
