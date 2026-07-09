import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Middleware içinde Supabase oturumunu tazeler ve `(app)` grubunu korur
 * (Bölüm 23.1: "Middleware ile (app) korunur; RLS ikinci hat").
 * Not: middleware Edge runtime'da çalışır; burada `server-only` üzerinden
 * geçen `lib/env.ts` yerine `process.env`'e doğrudan erişilir.
 */
export async function updateSession(request: NextRequest) {
  // Cron rotası (Bölüm 21.1) kullanıcı oturumuyla değil `CRON_SECRET`
  // header'ıyla çağrılır; kendi doğrulamasını route içinde yapar — burada
  // oturumsuz-kullanıcı yönlendirmesine tabi tutulmaz.
  if (request.nextUrl.pathname.startsWith("/api/cron")) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        supabaseResponse = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          supabaseResponse.cookies.set(name, value, options);
        }
      },
    },
  });

  // Perf: `auth.getUser()` her istekte Supabase Auth sunucusuna gerçek bir ağ
  // isteği atıyordu (middleware `matcher`'ı neredeyse her navigasyonu
  // kapsadığından bu, HER sayfa yüklemesinde bir round-trip demekti). Proje
  // asimetrik (ES256) imzalama anahtarı kullandığından `auth.getClaims()`
  // aynı doğrulamayı WebCrypto ile YEREL yapar (Edge Runtime'da desteklenen
  // standart bir Web API) — RSC katmanında zaten bu nedenle tercih ediliyor
  // (bkz. `lib/supabase/server.ts`); middleware bu geçişi hiç yapmamıştı.
  const { data, error } = await supabase.auth.getClaims();
  const isAuthenticated = !error && !!data;

  const isAuthRoute = request.nextUrl.pathname.startsWith("/giris");

  if (!isAuthenticated && !isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/giris";
    return NextResponse.redirect(url);
  }

  if (isAuthenticated && isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
