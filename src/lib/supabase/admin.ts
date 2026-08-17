import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Supabase Auth Admin API istemcisi — service-role anahtarıyla, yalnızca
 * sunucu tarafı (`server-only` bunu derleme zamanında garanti eder, client
 * bundle'a asla girmez). Şu an TEK üretim kullanım yeri: hesap silme
 * (`actions/account.ts`, `auth.admin.deleteUser`) — `auth.users` satırının
 * kendisini silmek `anon`/`authenticated` anahtarıyla mümkün değil, yalnızca
 * Admin API bunu yapabilir. `db/__tests__/test-db.ts`'nin test-fixture
 * admin client'ıyla AYNI desen (lazy singleton, autoRefresh/persist kapalı) —
 * kasıtlı olarak paylaşılmıyor, çünkü o dosya yalnızca test bağlamı için var
 * ve production kodu asla test dosyası import etmemeli.
 */
let cachedAdminClient: ReturnType<typeof createClient> | null = null;

export function createSupabaseAdminClient() {
  if (cachedAdminClient) return cachedAdminClient;
  cachedAdminClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return cachedAdminClient;
}
