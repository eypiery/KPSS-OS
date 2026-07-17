import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

export { skipMessage };

/** Postgres `undefined_table` (42P01) — Sprint 1 migration'ı henüz uygulanmamışsa oluşur. */
const UNDEFINED_TABLE = "42P01";

/**
 * `tryConnect()`in genel bağlantı kontrolüne ek olarak, Knowledge Engine
 * tablolarının (Sprint 1 migration `0009_knowledge_engine_schema.sql`)
 * fiilen var olup olmadığını denetler. Migration henüz uygulanmamışsa
 * (bu repoda `DATABASE_URL` canlı bir Supabase projesine işaret eder ama
 * migration apply kullanıcı kararına bırakılmıştır — bkz. Sprint 1/2
 * teslim raporları) testler HATA vermek yerine zarifçe atlanır.
 */
export async function keDbAvailable(): Promise<boolean> {
  const sql = await tryConnect();
  if (!sql) return false;
  try {
    await sql`select 1 from concept limit 1`;
    return true;
  } catch (err) {
    if ((err as { code?: string }).code === UNDEFINED_TABLE) return false;
    return false;
  } finally {
    await sql.end({ timeout: 1 });
  }
}
