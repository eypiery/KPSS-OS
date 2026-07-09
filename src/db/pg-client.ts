import "server-only";
import postgres from "postgres";
import { env } from "@/lib/env";

/**
 * Tek paylaşılan postgres.js bağlantı havuzu. `db/client.ts` (service-role)
 * ve `db/rls-client.ts` (RLS'li, `set local role`/`set_config` transaction-
 * scope'tur) bu havuzu paylaşır — iki ayrı `postgres()` çağrısı iki ayrı
 * bağlantı havuzu açardı (Supabase pooler kotasını gereksiz ikiye katlardı).
 */
export const pgClient = postgres(env.DATABASE_URL, { prepare: false });
