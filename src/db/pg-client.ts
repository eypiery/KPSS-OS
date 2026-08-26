import "server-only";
import postgres from "postgres";
import { env } from "@/lib/env";
import { resolveReadDatabaseUrl } from "./resolve-read-url";

/**
 * Tek paylaşılan postgres.js bağlantı havuzu. `db/client.ts` (service-role)
 * ve `db/rls-client.ts` (RLS'li, `set local role`/`set_config` transaction-
 * scope'tur) bu havuzu paylaşır — iki ayrı `postgres()` çağrısı iki ayrı
 * bağlantı havuzu açardı (Supabase pooler kotasını gereksiz ikiye katlardı).
 */
export const pgClient = postgres(env.DATABASE_URL, { prepare: false });

/**
 * DB-SCALE-A — okuma-yolu havuzu (§3/§10). `DATABASE_READ_URL` tanımlı
 * DEĞİLSE (bugünkü durum) `pgClient` İLE AYNI nesneye düşer — Supabase
 * pooler kotasını gereksiz ikiye katlayan ikinci bir TCP havuzu AÇILMAZ
 * (yukarısıyla aynı gerekçe). `DATABASE_READ_URL` tanımlıysa (gelecekte
 * gerçek bir read replica) BAĞIMSIZ, kendi havuzuna sahip AYRI bir istemci
 * açılır. Modül-seviyesinde TEK KEZ oluşturulur (process-level singleton) —
 * hiçbir istek/fonksiyon çağrısı yeni bir `postgres()` örneği AÇMAZ (§10).
 */
export const pgReadClient = env.DATABASE_READ_URL
  ? postgres(resolveReadDatabaseUrl(env.DATABASE_URL, env.DATABASE_READ_URL), { prepare: false })
  : pgClient;
