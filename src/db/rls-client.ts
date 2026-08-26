import "server-only";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { pgClient, pgReadClient } from "./pg-client";
import * as schema from "./schema";

/**
 * Kullanıcı-bağlamlı (RLS'e tabi) Drizzle bağlantısı.
 *
 * Mimari Bölüm 8 ilke 3 / Bölüm 12.5: kullanıcı-bağlamlı server action'larda
 * `user_id` kolonunun default'u `auth.uid()`dir ve RLS politikaları
 * (`owner_all`) `user_id = auth.uid()` koşuluna dayanır. Supabase'in
 * `auth.uid()` fonksiyonu şu şekilde tanımlıdır:
 *   select current_setting('request.jwt.claims', true)::json->>'sub'
 * Ham bir Postgres bağlantısında bu ayar yalnızca oturumda açıkça
 * set edilirse çözülür — bu fonksiyon her çağrıyı kendi transaction'ında
 * `request.jwt.claims` + `role authenticated` ile sarmalar (Supabase'in
 * Drizzle+RLS için resmî önerdiği desen).
 *
 * Cron/service-role bu istisnanın DIŞINDADIR: cron her zaman `db/client.ts`
 * (service-role, RLS bypass) kullanır ve `user_id`yi açıkça
 * `env.OWNER_USER_ID` ile verir (RT2-07) — asla bu dosyayı kullanmaz.
 *
 * Uygulama notu: transaction `client.begin()` (ham postgres.js) yerine
 * Drizzle'ın kendi `db.transaction()` API'siyle açılır. postgres.js'in
 * transaction-scoped `Sql` nesnesi `.options` taşımaz (yalnızca üst-seviye
 * client'ta vardır); `drizzle()`'ı bu scoped nesneyle tekrar çağırmak
 * `client.options.parsers` erişiminde çalışma zamanı hatası üretir.
 * `db.transaction()` ise session'ı yeniden `drizzle()` ile sarmalamadan,
 * zaten kurulmuş dialect/options'ı yeniden kullanarak transaction'ı yönetir.
 *
 * `pgClient` (`db/client.ts` ile paylaşılan tek postgres.js havuzu, bkz.
 * `pg-client.ts`) burada ayrı bir `drizzle()` sarmalayıcısıyla kullanılır —
 * `set local role`/`set_config(..., true)` transaction-scope olduğundan
 * havuzu paylaşmak güvenlidir, her transaction kendi ayarını taşır.
 */
const db = drizzle(pgClient, { schema });

export type RlsTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function withRlsDb<T>(
  authenticatedUserId: string,
  callback: (tx: RlsTx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const claims = JSON.stringify({
      sub: authenticatedUserId,
      role: "authenticated",
    });

    await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
    await tx.execute(sql`set local role authenticated`);

    return callback(tx);
  });
}

/**
 * DB-SCALE-A — `withRlsDb`'nin okuma-yolu (replica-capable) eşleniği.
 * `pgReadClient` (`DATABASE_READ_URL` yoksa `pgClient` İLE AYNI havuz —
 * bkz. `pg-client.ts`) üzerinde AYNI RLS bağlamını (`request.jwt.claims` +
 * `role authenticated`) kurar — RLS zayıflatılmaz, yalnızca bağlantı havuzu
 * değişebilir.
 *
 * Ayrıca transaction'ı Postgres seviyesinde GERÇEKTEN salt-okunur yapar
 * (`set local transaction_read_only`, §5) — `DATABASE_READ_URL` bugün
 * yazılabilir TEST primary'sine işaret etse BİLE, bu yoldan kazara bir
 * INSERT/UPDATE/DELETE RLS politikasına varmadan, Postgres'in transaction-
 * mode kontrolünde başarısız olur (TypeScript isimlendirmesine güvenen bir
 * kural DEĞİL, veritabanı seviyesinde yapısal bir garanti).
 *
 * Callback imzası `withRlsDb` ile AYNI `RlsTx` tipini paylaşır — `application/
 * social/*`teki Core fonksiyonları (`getHomeFeedCore` vb.) hangi yoldan
 * çağrıldığını bilmez/umursamaz, DEĞİŞİKLİK gerektirmez.
 */
const readDb = drizzle(pgReadClient, { schema });

export async function withRlsReadDb<T>(
  authenticatedUserId: string,
  callback: (tx: RlsTx) => Promise<T>,
): Promise<T> {
  return readDb.transaction(async (tx) => {
    const claims = JSON.stringify({
      sub: authenticatedUserId,
      role: "authenticated",
    });

    await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
    await tx.execute(sql`set local role authenticated`);
    await tx.execute(sql`set local transaction_read_only = on`);

    return callback(tx);
  });
}
