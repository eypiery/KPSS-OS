/**
 * DB-SCALE-A — okuma-URL çözümü SAF bir fonksiyon olarak izole edilir.
 * `pg-client.ts` "server-only" import ettiğinden Vitest'in birim config'inde
 * (Node ortamı, gerçek Supabase'e dokunmaz) doğrudan test edilemez; bu dosya
 * hiçbir yan etki/import taşımadığından `resolveTestEnvironmentFromEnv`
 * (`db/__tests__/test-env.ts`) ile AYNI ilkeyle birim seviyesinde
 * test edilebilir kalır.
 *
 * `DATABASE_READ_URL` tanımlı değilse (bugünkü durum — gerçek bir read
 * replica yok) okuma yolu `writeUrl`e GÜVENLE düşer (§2). Boş string de
 * "tanımsız" sayılır (ör. `.env`de değer bırakılmış ama boş bırakılmış bir
 * satır, sessizce write URL'e düşmeli — bir bağlantı hatasına DEĞİL).
 */
export function resolveReadDatabaseUrl(writeUrl: string, readUrl: string | undefined): string {
  return readUrl && readUrl.length > 0 ? readUrl : writeUrl;
}
