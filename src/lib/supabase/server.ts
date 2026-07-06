import "server-only";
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
