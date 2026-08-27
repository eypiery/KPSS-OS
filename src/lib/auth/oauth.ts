import type { Provider } from "@supabase/supabase-js";

export const SUPPORTED_OAUTH_PROVIDERS = ["google", "facebook", "apple"] as const satisfies readonly Provider[];

export type SupportedOAuthProvider = (typeof SUPPORTED_OAUTH_PROVIDERS)[number];

export type OAuthCallbackOutcome = "success" | "onboarding-pending" | "invalid";

export type OAuthCallbackRedirectInput =
  | { kind: "success"; nextPath: string | null }
  | { kind: "onboarding-pending" }
  | { kind: "invalid" };

const DEFAULT_AUTHENTICATED_REDIRECT = "/";
const OAUTH_ERROR_REDIRECT = "/giris";

const ALLOWED_OAUTH_NEXT_PREFIXES = [
  "/",
  "/program",
  "/gunluk",
  "/tekrarlar",
  "/denemeler",
  "/yanlislar",
  "/notlar",
  "/analiz",
  "/ayarlar",
  "/sosyal",
] as const;

const DISALLOWED_AUTH_PREFIXES = ["/giris", "/kayit", "/auth"] as const;

export function isSupportedOAuthProvider(provider: string | null): provider is SupportedOAuthProvider {
  return SUPPORTED_OAUTH_PROVIDERS.some((supportedProvider) => supportedProvider === provider);
}

export function getSafeOAuthNextPath(nextPath: string | null): string {
  if (!nextPath) return DEFAULT_AUTHENTICATED_REDIRECT;
  if (!nextPath.startsWith("/") || nextPath.startsWith("//") || nextPath.includes("\\") || /[\u0000-\u001f]/.test(nextPath)) {
    return DEFAULT_AUTHENTICATED_REDIRECT;
  }

  const parsed = new URL(nextPath, "https://kpss-os.local");
  const pathname = parsed.pathname;

  if (DISALLOWED_AUTH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return DEFAULT_AUTHENTICATED_REDIRECT;
  }

  const isAllowed = ALLOWED_OAUTH_NEXT_PREFIXES.some((prefix) => {
    if (prefix === "/") return pathname === "/";
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
  });

  return isAllowed ? `${pathname}${parsed.search}${parsed.hash}` : DEFAULT_AUTHENTICATED_REDIRECT;
}

export function buildOAuthRedirectTo(siteOrigin: string, nextPath: string | null): string {
  const url = new URL("/auth/callback", normalizeSiteOrigin(siteOrigin));
  url.searchParams.set("next", getSafeOAuthNextPath(nextPath));
  return url.toString();
}

export function resolveOAuthCallbackOutcome(input: {
  hasCode: boolean;
  hasProviderError: boolean;
  exchangeFailed: boolean;
  provisioningFailed: boolean;
}): OAuthCallbackOutcome {
  if (input.hasProviderError || !input.hasCode || input.exchangeFailed) return "invalid";
  if (input.provisioningFailed) return "onboarding-pending";
  return "success";
}

export function buildOAuthCallbackRedirectUrl(requestUrl: URL, input: OAuthCallbackRedirectInput): URL {
  const redirectUrl = new URL(requestUrl.origin);

  if (input.kind === "success") {
    const safeNextPath = getSafeOAuthNextPath(input.nextPath);
    redirectUrl.pathname = new URL(safeNextPath, redirectUrl.origin).pathname;
    redirectUrl.search = new URL(safeNextPath, redirectUrl.origin).search;
    redirectUrl.hash = "";
    return redirectUrl;
  }

  if (input.kind === "onboarding-pending") {
    redirectUrl.pathname = DEFAULT_AUTHENTICATED_REDIRECT;
    redirectUrl.searchParams.set("onboarding", "pending");
    return redirectUrl;
  }

  redirectUrl.pathname = OAUTH_ERROR_REDIRECT;
  redirectUrl.searchParams.set("hata", "oauth");
  return redirectUrl;
}

export function getOAuthSiteOrigin(requestUrl: URL): string {
  const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.SITE_URL;
  if (configuredOrigin) return normalizeSiteOrigin(configuredOrigin);
  if (process.env.NODE_ENV === "production") {
    throw new Error("OAuth site origin tanımlı değil.");
  }
  return normalizeSiteOrigin(requestUrl.origin);
}

function normalizeSiteOrigin(origin: string): string {
  const url = new URL(origin);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("OAuth site origin yalnızca http/https olabilir.");
  }
  return url.origin;
}
