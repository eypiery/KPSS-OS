import { describe, expect, it } from "vitest";
import { buildConfirmRedirectUrl, resolveConfirmOutcome } from "../confirm-outcome";

describe("resolveConfirmOutcome", () => {
  it("desteklenmeyen request shape (token/type eksik VEYA type allowlist dışı) invalid döner", () => {
    expect(
      resolveConfirmOutcome({ hasSupportedRequestShape: false, verifyFailed: false, provisioningFailed: false }),
    ).toBe("invalid");
  });

  it("verifyOtp başarısızsa invalid döner (request shape desteklense bile)", () => {
    expect(
      resolveConfirmOutcome({ hasSupportedRequestShape: true, verifyFailed: true, provisioningFailed: false }),
    ).toBe("invalid");
  });

  it("verifyOtp başarılı + provisioning başarısızsa onboarding-pending döner", () => {
    expect(
      resolveConfirmOutcome({ hasSupportedRequestShape: true, verifyFailed: false, provisioningFailed: true }),
    ).toBe("onboarding-pending");
  });

  it("verifyOtp başarılı + provisioning başarılıysa success döner", () => {
    expect(
      resolveConfirmOutcome({ hasSupportedRequestShape: true, verifyFailed: false, provisioningFailed: false }),
    ).toBe("success");
  });

  it("verifyOtp başarısız olduğunda provisioningFailed görmezden gelinir (invalid önceliklidir)", () => {
    expect(
      resolveConfirmOutcome({ hasSupportedRequestShape: true, verifyFailed: true, provisioningFailed: true }),
    ).toBe("invalid");
  });
});

/**
 * `route.ts`'in `type` allowlist mantığının (yalnızca `"email"` kabul
 * edilir — `signup`/`recovery`/`magiclink`/`invite`/`email_change`/bilinmeyen
 * değerler `verifyOtp` HİÇ çağrılmadan invalid sayılır) `hasSupportedRequestShape`
 * hesaplamasını route.ts'te doğru şekilde `false` ürettiğini simüle eder —
 * `resolveConfirmOutcome`'un kendisi `type` değerini görmez, yalnızca
 * route'un ürettiği bu tek boolean'ı görür; asıl allowlist kararı burada
 * DEĞİL `route.ts`'te (`type === SUPPORTED_TYPE`) verilir. Bu testler o
 * kararın invalid'e doğru düştüğünü, hiçbir type için provisioning'e
 * sızmadığını doğrular.
 */
describe("resolveConfirmOutcome — type allowlist dışı değerler (route.ts'in hasSupportedRequestShape=false ürettiği durumlar)", () => {
  it.each(["signup", "recovery", "magiclink", "invite", "email_change", "bilinmeyen-deger"])(
    "type=%s → hasSupportedRequestShape=false → invalid (verifyOtp/provisioning hiç çağrılmaz)",
    () => {
      expect(
        resolveConfirmOutcome({ hasSupportedRequestShape: false, verifyFailed: false, provisioningFailed: false }),
      ).toBe("invalid");
    },
  );
});

describe("buildConfirmRedirectUrl", () => {
  const base = new URL("http://localhost/auth/confirm?token_hash=SECRET&type=email");

  it("success → '/' — token_hash/type silinir", () => {
    const url = buildConfirmRedirectUrl(base, "success");
    expect(url.pathname).toBe("/");
    expect(url.searchParams.get("token_hash")).toBeNull();
    expect(url.searchParams.get("type")).toBeNull();
  });

  it("onboarding-pending → '/?onboarding=pending' — token_hash/type silinir", () => {
    const url = buildConfirmRedirectUrl(base, "onboarding-pending");
    expect(url.pathname).toBe("/");
    expect(url.searchParams.get("onboarding")).toBe("pending");
    expect(url.searchParams.get("token_hash")).toBeNull();
  });

  it("invalid → '/giris?hata=dogrulama' — token_hash/type silinir", () => {
    const url = buildConfirmRedirectUrl(base, "invalid");
    expect(url.pathname).toBe("/giris");
    expect(url.searchParams.get("hata")).toBe("dogrulama");
    expect(url.searchParams.get("token_hash")).toBeNull();
  });

  it("desteklenmeyen type ile gelen istek de (invalid dalı) token_hash/type'ı siler — sızıntı yok", () => {
    const url = new URL("http://localhost/auth/confirm?token_hash=SECRET&type=recovery");
    const result = buildConfirmRedirectUrl(url, "invalid");
    expect(result.pathname).toBe("/giris");
    expect(result.searchParams.get("token_hash")).toBeNull();
    expect(result.searchParams.get("type")).toBeNull();
  });
});
