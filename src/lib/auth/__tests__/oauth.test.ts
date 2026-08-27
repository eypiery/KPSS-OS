import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildOAuthCallbackRedirectUrl,
  buildOAuthRedirectTo,
  getSafeOAuthNextPath,
  isSupportedOAuthProvider,
  resolveOAuthCallbackOutcome,
  SUPPORTED_OAUTH_PROVIDERS,
} from "../oauth";

describe("OAuth provider allowlist", () => {
  it("yalnızca Google, Facebook ve Apple kabul edilir", () => {
    expect(SUPPORTED_OAUTH_PROVIDERS).toEqual(["google", "facebook", "apple"]);
    expect(isSupportedOAuthProvider("google")).toBe(true);
    expect(isSupportedOAuthProvider("facebook")).toBe(true);
    expect(isSupportedOAuthProvider("apple")).toBe(true);
  });

  it("desteklenmeyen provider reddedilir", () => {
    expect(isSupportedOAuthProvider("github")).toBe(false);
    expect(isSupportedOAuthProvider("")).toBe(false);
    expect(isSupportedOAuthProvider(null)).toBe(false);
  });
});

describe("OAuth redirect güvenliği", () => {
  it("güvenli göreli dönüşleri korur", () => {
    expect(getSafeOAuthNextPath("/program")).toBe("/program");
    expect(getSafeOAuthNextPath("/notlar?ders=turkce")).toBe("/notlar?ders=turkce");
  });

  it("açık redirect ve desteklenmeyen yolları ana sayfaya düşürür", () => {
    expect(getSafeOAuthNextPath("https://evil.test")).toBe("/");
    expect(getSafeOAuthNextPath("//evil.test")).toBe("/");
    expect(getSafeOAuthNextPath("/auth/callback?next=/program")).toBe("/");
    expect(getSafeOAuthNextPath("/giris")).toBe("/");
    expect(getSafeOAuthNextPath(null)).toBe("/");
  });

  it("callback redirectTo, /auth/callback ve encode edilmiş güvenli next içerir", () => {
    const redirectTo = buildOAuthRedirectTo("https://kpss.example.com/", "/program?tab=bugun");
    expect(redirectTo).toBe("https://kpss.example.com/auth/callback?next=%2Fprogram%3Ftab%3Dbugun");
  });

  it("callback sonucu her zaman aynı origin içinde kalır", () => {
    const url = buildOAuthCallbackRedirectUrl(new URL("https://kpss.example.com/auth/callback?next=//evil.test"), {
      kind: "success",
      nextPath: "//evil.test",
    });

    expect(url.origin).toBe("https://kpss.example.com");
    expect(url.pathname).toBe("/");
  });
});

describe("OAuth callback outcome", () => {
  it("provider hatası veya eksik code invalid döner", () => {
    expect(resolveOAuthCallbackOutcome({ hasCode: false, hasProviderError: false, exchangeFailed: false, provisioningFailed: false })).toBe("invalid");
    expect(resolveOAuthCallbackOutcome({ hasCode: true, hasProviderError: true, exchangeFailed: false, provisioningFailed: false })).toBe("invalid");
  });

  it("exchange başarısızsa invalid, provisioning başarısızsa onboarding-pending döner", () => {
    expect(resolveOAuthCallbackOutcome({ hasCode: true, hasProviderError: false, exchangeFailed: true, provisioningFailed: false })).toBe("invalid");
    expect(resolveOAuthCallbackOutcome({ hasCode: true, hasProviderError: false, exchangeFailed: false, provisioningFailed: true })).toBe("onboarding-pending");
  });

  it("code exchange ve provisioning başarılıysa success döner", () => {
    expect(resolveOAuthCallbackOutcome({ hasCode: true, hasProviderError: false, exchangeFailed: false, provisioningFailed: false })).toBe("success");
  });
});

describe("OAuth istemci yüzeyi", () => {
  it("client provider secret veya userId sözleşmesi taşımaz", () => {
    const source = readFileSync("src/lib/auth/oauth.ts", "utf8");
    expect(source).not.toMatch(/client_secret|provider_secret|service_role|SUPABASE_SERVICE_ROLE/i);
    expect(source).not.toMatch(/clientUserId|userIdFromClient/i);
  });

  it("OAuth başlangıç route'u Supabase signInWithOAuth + server redirectTo sözleşmesini kullanır", () => {
    const source = readFileSync("src/app/auth/oauth/[provider]/route.ts", "utf8");
    expect(source).toContain("signInWithOAuth");
    expect(source).toContain("redirectTo");
    expect(source).not.toMatch(/scopes:/);
    expect(source).not.toMatch(/client_secret|provider_secret|SUPABASE_SERVICE_ROLE/i);
  });

  it("OAuth callback route'u auth code exchange ve canonical provisioning yolunu kullanır", () => {
    const source = readFileSync("src/app/auth/callback/route.ts", "utf8");
    expect(source).toContain("exchangeCodeForSession(code)");
    expect(source).toContain("ensureProgramProvisioned");
    expect(source).not.toMatch(/clientUserId|userIdFromClient/i);
  });
});
