import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * P1-Eb — `/giris`/`/kayit` ("zaten oturumluysa `/`'ye sek") ile
 * `/auth/confirm` (callback — HER ZAMAN çalışabilmeli, oturum durumundan
 * bağımsız) davranışı BİLEREK iki ayrı saf fonksiyona ayrılmıştır. Aksi
 * halde `/auth/confirm`'ü `isPublicAuthPage`'e lump etmek, zaten oturumlu
 * bir kullanıcının (ör. iki cihazdan aynı hesap, veya link'e tekrar tıklama)
 * `verifyOtp`'yi HİÇ çalıştırmadan `/`'ye sekilmesine yol açar — bugün
 * zararsız (yalnızca signup type='email' var), ama email-change gibi başka
 * `verifyOtp` type'ları eklenirse davranışı sessizce kırar. Saf fonksiyonlar
 * (yalnızca `pathname` alır) — DB/network bağımlılığı yok, unit test edilebilir.
 */
/**
 * Boundary-safe eşleştirme: `startsWith("/giris")` gibi çıplak bir prefix
 * kontrolü `/giris-test` veya `/kayit-foo` gibi TAMAMEN alakasız (ve
 * teorik olarak var olabilecek) yolları da yanlışlıkla eşleştirirdi —
 * bu fonksiyon ya TAM eşleşme ya da `/` ile devam eden gerçek bir alt yol arar.
 */
function matchesRoute(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}

export function isPublicAuthPage(pathname: string): boolean {
  return matchesRoute(pathname, "/giris") || matchesRoute(pathname, "/kayit");
}

export function isAuthCallback(pathname: string): boolean {
  return (
    matchesRoute(pathname, "/auth/confirm") ||
    matchesRoute(pathname, "/auth/callback") ||
    matchesRoute(pathname, "/auth/oauth")
  );
}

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

  // Callback her zaman çalışabilsin — oturum durumundan bağımsız (bkz.
  // dosya-üstü yorum). `getClaims()`'e hiç gerek yok — cron'la aynı erken-
  // dönüş deseni.
  if (isAuthCallback(request.nextUrl.pathname)) {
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

  const { pathname } = request.nextUrl;

  if (!isAuthenticated && !isPublicAuthPage(pathname)) {
    // API rotaları kimlik doğrulamayı route içinde yapar ve JSON durum kodu
    // döndürür (`/api/ai-coach/ask` → 401 `getAuthenticatedUser()` üzerinden;
    // `/api/cron` → 401 `CRON_SECRET` üzerinden). Bir `fetch`/XHR çağrısına
    // HTML `/giris` yönlendirmesi (307) vermek yanlış sözleşmedir — istemci
    // anlamsız bir login sayfası alır. `/api/cron`'un yukarıdaki erken
    // dönüşüyle aynı gerekçe; route'a bırak, kendi 401'ini döndürsün.
    if (pathname.startsWith("/api/")) {
      return supabaseResponse;
    }
    const url = request.nextUrl.clone();
    url.pathname = "/giris";
    return NextResponse.redirect(url);
  }

  if (isAuthenticated && isPublicAuthPage(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
