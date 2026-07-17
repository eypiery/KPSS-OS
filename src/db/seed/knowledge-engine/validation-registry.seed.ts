import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { validationRule } from "../../schema/knowledge-engine/validation";
import { ALL_RULE_DESCRIPTORS, REGISTRY_VERSION } from "@/domain/knowledge-engine/validation/registry-data";

/**
 * `validation_rule` registry seed — Technical Architecture §4.2:
 * "the `validation_rule` table (`VAL-#### ↔ source code`, level, category,
 * overridable) is seeded from the Validation Rules registry as versioned
 * reference data (Validation §7.0.2, §16.2), through the existing
 * `src/db/seed` mechanism. The seed carries the **mapping only**, never
 * rule *content* (Validation "Zero New Rules")."
 *
 * SSoT: `ALL_RULE_DESCRIPTORS` (Sprint 4, `domain/knowledge-engine/
 * validation/registry-data.ts`) — aynı 91 kayıt `RuleRegistry`i (motor,
 * bellek-içi) besler. Bu dosya o kaynağı KOPYALAMAZ/YENİDEN YAZMAZ;
 * doğrudan import edip DB'ye satır satır aktarır (DRY, Zero New Rules).
 *
 * İdempotent: `valId` (PK) üzerinden `ON CONFLICT DO UPDATE` — bir
 * sonraki release registry eşlemesini değiştirirse (Validation §16.2
 * "versiyonlanmış referans verisi"), yeniden seed çalıştırmak eski
 * satırları GÜNCELLER, çift satır/duplicate-key hatası ÜRETMEZ.
 *
 * Bu seed, Sprint 7'de keşfedilen bir gerçek boşluğu kapatır:
 * `audit_log.rule_ref`/`exception_record.rule`/`override_record.rule`
 * hepsi `validation_rule.val_id`e FK'lidir (Sprint 1 şeması); tablo boş
 * olduğu sürece gerçek bir `VAL-####` ile bile bu üç tabloya yazmak FK
 * ihlaliyle başarısız olurdu (bkz. Sprint 7 teslim raporu §7).
 */
export async function seedValidationRegistry<TSchema extends Record<string, unknown>>(
  db: PostgresJsDatabase<TSchema>,
): Promise<{ readonly seeded: number }> {
  if (ALL_RULE_DESCRIPTORS.length === 0) return { seeded: 0 };

  await db
    .insert(validationRule)
    .values(
      ALL_RULE_DESCRIPTORS.map((descriptor) => ({
        valId: descriptor.valId,
        sourceCode: descriptor.sourceCode,
        level: descriptor.level,
        category: descriptor.category,
        overridable: descriptor.overridable,
      })),
    )
    .onConflictDoUpdate({
      target: validationRule.valId,
      set: {
        sourceCode: sql`excluded.source_code`,
        level: sql`excluded.level`,
        category: sql`excluded.category`,
        overridable: sql`excluded.overridable`,
      },
    });

  return { seeded: ALL_RULE_DESCRIPTORS.length };
}

async function main() {
  config({ path: ".env.local" });
  config({ path: ".env" });

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL tanımlı değil (.env.local kontrol edin).");
  }

  const client = postgres(databaseUrl, { max: 1, prepare: false });
  const db = drizzle(client);

  console.log(`Seed başlıyor: validation_rule (registry sürümü ${REGISTRY_VERSION})...`);
  const { seeded } = await seedValidationRegistry(db);
  console.log(`  validation_rule: ${seeded} kayıt seed edildi (upsert).`);
  console.log("Seed tamamlandı.");

  await client.end();
}

/**
 * Yalnızca doğrudan `tsx` ile çalıştırılınca (`npm run db:seed:validation-registry`)
 * `main()`ı tetikler. `seedValidationRegistry` başka bir modülden (ör. entegrasyon
 * testi) import edildiğinde bu dosya YAN ETKİSİZ yüklenir — mevcut `migrate.ts`/
 * `index.ts`/`program.ts` script'lerinin hiçbiri test edilebilir olmadığından
 * (yalnızca CLI amaçlıdır) bu depoda ilk kez izlenen bir korumadır; ESM'de
 * standart eşdeğeri (`require.main === module` CJS-özeldir, bu proje ESM
 * araç zincirinde çalışır — tsconfig `"module": "esnext"`, Vitest/Vite de ESM).
 */
const isDirectRun = process.argv[1] !== undefined && process.argv[1] === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error("Seed hatası:", err);
    process.exit(1);
  });
}
