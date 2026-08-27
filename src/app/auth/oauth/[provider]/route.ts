import { NextResponse, type NextRequest } from "next/server";
import { buildOAuthRedirectTo, getOAuthSiteOrigin, getSafeOAuthNextPath, isSupportedOAuthProvider } from "@/lib/auth/oauth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type OAuthRouteContext = {
  params: Promise<{ provider: string }>;
};

export async function GET(request: NextRequest, context: OAuthRouteContext) {
  const { provider } = await context.params;
  const requestUrl = request.nextUrl;

  if (!isSupportedOAuthProvider(provider)) {
    return NextResponse.redirect(new URL("/giris?hata=oauth", requestUrl.origin));
  }

  const nextPath = getSafeOAuthNextPath(requestUrl.searchParams.get("next"));

  let redirectTo: string;
  try {
    redirectTo = buildOAuthRedirectTo(getOAuthSiteOrigin(requestUrl), nextPath);
  } catch {
    return NextResponse.redirect(new URL("/giris?hata=oauth", requestUrl.origin));
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
    },
  });

  if (error || !data.url) {
    return NextResponse.redirect(new URL("/giris?hata=oauth", requestUrl.origin));
  }

  return NextResponse.redirect(data.url);
}
