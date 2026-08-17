/**
 * `route.ts`'in dallanma/redirect kararı — I/O'dan (verifyOtp, provisioning)
 * BİLEREK ayrıştırılmış saf mantık. `createSupabaseServerClient()` `next/
 * headers`'ın `cookies()`'ine bağımlı olduğundan gerçek Next.js request
 * scope'u dışında (ör. Vitest) çağrılamaz — ampirik olarak doğrulandı
 * (`cookies was called outside a request scope`), tıpkı
 * `wrong-answer-photo.integration.test.ts`'in kendi dosya-üstü yorumunda
 * belgelediği aynı sınır. Route'un GERÇEK dallanma mantığı bu iki saf
 * fonksiyona taşınarak DB/network olmadan test edilebilir hale getirildi;
 * `route.ts` yalnızca bunları çağıran ince bir kabuk kalır.
 */

export type ConfirmOutcome = "success" | "onboarding-pending" | "invalid";

/**
 * `hasSupportedRequestShape` — yalnızca `token_hash` VARLIĞINI değil, `type`
 * değerinin bu route'un desteklediği TEK türle (`"email"` — signup
 * confirmation) eşleştiğini de ifade eder. `route.ts` bu bayrağı yalnızca
 * `type === "email"` olduğunda `true` verir; `signup`/`recovery`/
 * `magiclink`/`invite`/`email_change` veya bilinmeyen bir değer `false`
 * getirir — bu route ileride başka OTP flow'ları için BİLİNÇLİ olarak
 * genişletilene kadar `verifyOtp` hiç çağrılmaz.
 */
export function resolveConfirmOutcome(input: {
  hasSupportedRequestShape: boolean;
  verifyFailed: boolean;
  provisioningFailed: boolean;
}): ConfirmOutcome {
  if (!input.hasSupportedRequestShape || input.verifyFailed) return "invalid";
  if (input.provisioningFailed) return "onboarding-pending";
  return "success";
}

/**
 * Token/hash query parametreleri HER dalda (başarı dahil) URL'den silinir —
 * tek-kullanımlık gizli değerin redirect hedefine taşınmaması için.
 */
export function buildConfirmRedirectUrl(requestUrl: URL, outcome: ConfirmOutcome): URL {
  const url = new URL(requestUrl.toString());
  url.searchParams.delete("token_hash");
  url.searchParams.delete("type");

  if (outcome === "success") {
    url.pathname = "/";
    return url;
  }

  if (outcome === "onboarding-pending") {
    url.pathname = "/";
    url.searchParams.set("onboarding", "pending");
    return url;
  }

  url.pathname = "/giris";
  url.searchParams.set("hata", "dogrulama");
  return url;
}
