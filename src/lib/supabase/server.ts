import "server-only";
import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

/**
 * Supabase Auth için sunucu tarafı client (RSC / Server Action / Route Handler).
 * Yalnızca Auth için kullanılır — uygulama verisi Drizzle ile okunur/yazılır
 * (Bölüm 18: "Okumalar RSC ─► Drizzle", "Yazmalar Server Action ─► Drizzle").
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();

  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Component içinden çağrılırsa cookie set edilemez;
          // middleware oturum yenilemesini zaten üstlenir.
        }
      },
    },
  });
}

export type AuthenticatedUser = { id: string; email: string | null };

/**
 * `auth.getUser()` her çağrıda Supabase Auth sunucusuna gerçek bir ağ isteği
 * atardı (JWT'ye körü körüne güvenmemek için kasıtlı bir seçimdi). Bu proje
 * asimetrik (ES256) imzalama anahtarı kullandığından `auth.getClaims()` aynı
 * kriptografik doğrulamayı WebCrypto ile YEREL yapar — JWKS bir kez indirilip
 * önbelleğe alındıktan sonra ağ isteği atmaz (proje simetrik/HS256 anahtara
 * geçerse otomatik olarak `getUser()` ile aynı sunucu-doğrulamalı davranışa
 * düşer — güvenlik asla zayıflamaz, yalnızca hızlanma fırsatı kaçar).
 * Önceden yalnızca RSC render'ları içindi; artık Server Action'lar da
 * (`actions/*.ts`) aynı fonksiyonu kullanıyor — her tıklamada ayrı bir
 * `auth.getUser()` ağ turu yapılmasının önüne geçmek için (bkz. Bölüm 23.2).
 * `cache()` yalnızca tek bir istek içindeki tekrar çağrıları tekilleştirir;
 * Server Action'lar kendi isteklerinde zaten tek çağrı yapar.
 */
export const getAuthenticatedUser = cache(async (): Promise<AuthenticatedUser | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) return null;
  return { id: data.claims.sub, email: data.claims.email ?? null };
});

export const getAuthenticatedUserToken = cache(async (): Promise<string | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
});
