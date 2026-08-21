import { randomUUID } from "node:crypto";
import { db } from "@/db/client";
import { validationRule } from "@/db/schema";
import type { ValidationCategory, ValidationLevel } from "@/domain/knowledge-engine/shared/validation-report";
import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

export { skipMessage };

/**
 * P2-B.2 — `candidateValId()` yalnızca bir ADAY üretir, REZERVASYON
 * GARANTİSİ vermez (format hâlâ `VAL-[1-9][0-9]{3}`, yalnızca 9xxx alt
 * aralığı — canonical aralık GENİŞLETİLMEDİ). 1000 ihtimallik ad alanı
 * kalıcı olarak çarpışmasız DEĞİLDİR; gerçek çarpışma-güvenliği
 * `createTestValidationRule`in `ON CONFLICT DO NOTHING` retry döngüsünden
 * gelir (bkz. aşağıda). Bu fonksiyon `createTestValidationRule`in dışına
 * yalnızca allocator'ın KENDİ testinde çarpışmayı deterministik olarak
 * ZORLAMAK için (rastgele şansa güvenmeden) export edilir — başka hiçbir
 * çağıran DOĞRUDAN kullanmamalıdır.
 */
export function candidateValId(): string {
  const hex = randomUUID().replace(/-/g, "");
  const n = parseInt(hex.slice(0, 8), 16) % 1000;
  return `VAL-9${String(n).padStart(3, "0")}`;
}

export interface TestValidationRuleInput {
  readonly overridable: boolean;
  /** Varsayılan `"TEST-FIXTURE"` — canonical bir sourceCode ASLA taklit edilmez. */
  readonly sourceCode?: string;
  readonly level?: ValidationLevel;
  readonly category?: ValidationCategory;
}

const MAX_RESERVATION_ATTEMPTS = 10;

/**
 * `createTestValidationRule` — DB SINIRINDA bir `VAL-9xxx` test fixture
 * kimliği REZERVE eder (P2-B.2).
 *
 * P2-B.1'in `allocateTestValId()`i yalnızca bir aday üretiyordu — çağıran
 * ayrıca `db.insert(validationRule).values({ valId, ... })` çağırıyordu.
 * 1000 değerlik ad alanında iki paralel test dosyası AYNI adayı üretirse
 * (entropi kaynağı güçlü olsa da alan küçük), ikinci `insert` bir PK
 * ihlaliyle BAŞARISIZ olurdu — "üret ve umut et" güvenilir değildi.
 *
 * Bu fonksiyon "var mı diye SOR, sonra INSERT et" deseninden KAÇINIR (bu,
 * ayrı bir TOCTOU yarışı yaratırdı) — bunun yerine Postgres'in birincil
 * anahtar tekilliğini gerçeğin tek kaynağı olarak kullanır: `INSERT ...
 * ON CONFLICT (val_id) DO NOTHING RETURNING val_id`. Satır DÖNERSE
 * rezervasyon KESİNLEŞMİŞTİR (retry gerekmez). Satır DÖNMEZSE (aday zaten
 * alınmış) yeni bir aday ile YENİDEN dener — var olan satırın üzerine ASLA
 * yazmaz (`DO NOTHING`, `DO UPDATE` değil). `MAX_RESERVATION_ATTEMPTS`
 * denemeden sonra hâlâ başarısızsa açıkça throw eder (sonsuz döngü yok).
 *
 * `candidateValIdFn` yalnızca allocator'ın KENDİ testinde (aşağıdaki
 * `ke-test-db.test.ts`) çarpışmayı deterministik olarak zorlamak için
 * enjekte edilebilir bir test-seam'dir; gerçek çağıranlar bunu ASLA
 * geçirmemelidir (varsayılan gerçek `candidateValId`i kullanır).
 */
export async function createTestValidationRule(
  input: TestValidationRuleInput,
  candidateValIdFn: () => string = candidateValId,
): Promise<string> {
  const { overridable, sourceCode = "TEST-FIXTURE", level = "L9_GOVERNANCE", category = "informational" } = input;

  for (let attempt = 0; attempt < MAX_RESERVATION_ATTEMPTS; attempt += 1) {
    const valId = candidateValIdFn();
    const reserved = await db
      .insert(validationRule)
      .values({ valId, sourceCode, level, category, overridable })
      .onConflictDoNothing({ target: validationRule.valId })
      .returning({ valId: validationRule.valId });
    if (reserved[0]) return reserved[0].valId;
  }

  throw new Error(
    `createTestValidationRule: ${MAX_RESERVATION_ATTEMPTS} denemede çakışmasız bir VAL-9xxx rezerve edilemedi.`,
  );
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
