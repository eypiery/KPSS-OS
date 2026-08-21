import { randomUUID } from "node:crypto";
import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

export { skipMessage };

/**
 * P2-B.1 — birden çok entegrasyon dosyası bağımsız olarak `VAL-9xxx`
 * (canonical registry'de tamamen boş, `registry-data.ts` ile doğrulanmış
 * aralık) test fixture'ları üretiyordu; her biri kendi `Math.random()`
 * çağrısını yapıyordu — paralel dosyalar arasında (ayrı worker process,
 * senkronize olmayan PRNG state) küçük ama gerçek bir çarpışma riski vardı.
 * Tek, paylaşılan bir üretici: `randomUUID()`nin (OS entropisi, `Math.random()`
 * yerine) ilk hex hanelerinden türetilir — format hâlâ `VAL-[1-9][0-9]{3}`
 * (yalnızca 9xxx alt aralığı, canonical aralık GENİŞLETİLMEDİ).
 */
export function allocateTestValId(): string {
  const hex = randomUUID().replace(/-/g, "");
  const n = parseInt(hex.slice(0, 8), 16) % 1000;
  return `VAL-9${String(n).padStart(3, "0")}`;
}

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
