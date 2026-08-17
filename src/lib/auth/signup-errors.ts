/**
 * `supabase.auth.signUp()`'ın döndürdüğü hatayı sınıflandırır — GERÇEK
 * (validation/operasyonel) hatalar kullanıcıya gösterilir, hesap VARLIĞINI
 * açığa çıkarabilecek kodlar ise "generic" olarak işaretlenir (çağıran,
 * generic durumda başarı ekranıyla AYNI mesajı gösterir — bkz. `kayit/actions.ts`).
 *
 * Kod listesi node_modules/@supabase/auth-js/dist/module/lib/error-codes.d.ts
 * (yüklü paket sürümü, kurgu değil) içindeki gerçek `ErrorCode` union'ından
 * alınmıştır — bilinmeyen/gelecekte eklenecek bir kod varsayılan olarak
 * "operational" + jenerik mesaja düşer (fail-safe: enumeration'a değil,
 * kullanıcıya hata göstermeye yatkın taraf seçilir — bir hesabın var olup
 * olmadığını YANLIŞLIKLA jenerikleştirmemek, yanlışlıkla sızdırmaktan daha
 * az zararlı).
 */

export type SignUpErrorClassification =
  | { kind: "generic" }
  | { kind: "operational"; message: string };

/**
 * Hesap VARLIĞINI (var/yok) açığa çıkarabilecek kodlar — bunlar için
 * kullanıcıya ASLA farklı bir mesaj gösterilmez, başarı akışıyla aynı
 * "e-postanızı kontrol edin" ekranına düşer.
 */
const EXISTENCE_REVEALING_CODES: ReadonlySet<string> = new Set([
  "user_already_exists",
  "email_exists",
  "identity_already_exists",
  "email_conflict_identity_not_deletable",
  "single_identity_not_deletable",
]);

const OPERATIONAL_MESSAGES: Readonly<Record<string, string>> = {
  weak_password: "Parolanız yeterince güçlü değil. Daha uzun ve karışık bir parola deneyin.",
  validation_failed: "Girdiğiniz bilgiler geçersiz. Lütfen tekrar kontrol edin.",
  email_address_invalid: "Bu e-posta adresi kabul edilmiyor.",
  email_address_not_authorized: "Bu e-posta adresiyle kayıt şu anda mümkün değil.",
  over_email_send_rate_limit: "Çok fazla deneme yapıldı. Lütfen birkaç dakika sonra tekrar deneyin.",
  over_request_rate_limit: "Çok fazla istek gönderildi. Lütfen biraz sonra tekrar deneyin.",
  captcha_failed: "Doğrulama başarısız oldu. Lütfen tekrar deneyin.",
  signup_disabled: "Kayıt şu anda kapalı.",
  email_provider_disabled: "Şu anda e-posta gönderiminde bir sorun var. Lütfen daha sonra tekrar deneyin.",
  bad_json: "Geçersiz istek. Lütfen sayfayı yenileyip tekrar deneyin.",
};

const DEFAULT_OPERATIONAL_MESSAGE = "Beklenmeyen bir hata oluştu. Lütfen daha sonra tekrar deneyin.";

/**
 * `error` parametresi bilerek geniş tipli (`code`/`status` alanlarına sahip
 * herhangi bir nesne) — `AuthError`'ın tam tipini import etmeden test
 * edilebilir saf bir fonksiyon olması için.
 */
export function classifySignUpError(
  error: { code?: string | null; status?: number | null } | null | undefined,
): SignUpErrorClassification {
  if (!error) return { kind: "generic" };

  if (error.code && EXISTENCE_REVEALING_CODES.has(error.code)) {
    return { kind: "generic" };
  }

  if (error.status === 429) {
    return { kind: "operational", message: OPERATIONAL_MESSAGES.over_request_rate_limit };
  }

  if (error.code && error.code in OPERATIONAL_MESSAGES) {
    return { kind: "operational", message: OPERATIONAL_MESSAGES[error.code] };
  }

  return { kind: "operational", message: DEFAULT_OPERATIONAL_MESSAGE };
}
