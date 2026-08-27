import { NextResponse, type NextRequest } from "next/server";
import { ensureProgramProvisioned } from "@/application/program-provisioning";
import { withRlsDb } from "@/db/rls-client";
import { buildOAuthCallbackRedirectUrl, resolveOAuthCallbackOutcome } from "@/lib/auth/oauth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const requestUrl = request.nextUrl;
  const code = requestUrl.searchParams.get("code");
  const providerError = requestUrl.searchParams.get("error") ?? requestUrl.searchParams.get("error_code");
  const nextPath = requestUrl.searchParams.get("next");

  let exchangeFailed = true;
  let provisioningFailed = false;

  if (code && !providerError) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    exchangeFailed = !!error || !data.user;

    if (!exchangeFailed && data.user) {
      try {
        await withRlsDb(data.user.id, (tx) => ensureProgramProvisioned(tx, data.user.id));
      } catch (provisioningError) {
        provisioningFailed = true;
        console.error("[auth/callback] OAuth provisioning başarısız; AppLayout recovery tekrar deneyecek", {
          userId: data.user.id,
          error: provisioningError instanceof Error ? provisioningError.message : String(provisioningError),
        });
      }
    }
  }

  const outcome = resolveOAuthCallbackOutcome({
    hasCode: !!code,
    hasProviderError: !!providerError,
    exchangeFailed,
    provisioningFailed,
  });

  const redirectUrl = buildOAuthCallbackRedirectUrl(
    requestUrl,
    outcome === "success" ? { kind: "success", nextPath } : { kind: outcome },
  );
  return NextResponse.redirect(redirectUrl);
}
