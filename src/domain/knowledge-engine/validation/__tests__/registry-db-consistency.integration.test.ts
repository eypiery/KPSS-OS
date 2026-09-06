import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { validationRule } from "@/db/schema";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { ALL_RULE_DESCRIPTORS } from "../registry-data";
import { ALL_RULE_FUNCTIONS } from "../rules";

/**
 * Architecture §18.4 "Verification of this architecture": "A dedicated
 * consistency test suite asserts the cross-document mapping (§20) stays
 * intact: every seeded `VAL-####` maps to a real source code..."
 *
 * `registry-consistency.test.ts` (Sprint 4) zaten BELLEK-İÇİ üçgenin iki
 * ayağını (registry-data.ts ↔ rule functions) doğrular. Bu dosya ÜÇÜNCÜ
 * ayağı — Sprint 8'in seed ettiği GERÇEK DB tablosunu (`validation_rule`)
 * — aynı üçgene ekler: registry-data.ts (SSoT) ↔ validation_rule (DB,
 * Sprint 8 seed) ↔ ALL_RULE_FUNCTIONS (motor implementasyonu, Sprint 4).
 * Üçü de aynı 91 kaydı, birebir aynı alanlarla, YANSITMALIDIR — hiçbiri
 * kural İÇERİĞİ üretmez, yalnızca aynı SSoT'nin farklı yüzeyleridir
 * (Validation §7.0.2 "Zero New Rules").
 */
describe("Validation registry ↔ DB ↔ rule function üçlü tutarlılığı (Architecture §18.4)", () => {
  it("DB'deki her satır, registry-data.ts'teki karşılığıyla alan alan birebir aynıdır", async () => {
    const dbAvailable = await keDbAvailable();
    if (!dbAvailable) return skipMessage("registry-db-consistency — DB yok");

    const rows = await db.select().from(validationRule);
    const byValId = new Map(rows.map((r) => [r.valId, r]));

    expect(rows.length).toBeGreaterThanOrEqual(ALL_RULE_DESCRIPTORS.length);

    for (const descriptor of ALL_RULE_DESCRIPTORS) {
      const row = byValId.get(descriptor.valId);
      expect(row, `${descriptor.valId} DB'de bulunamadı — seed edilmemiş olabilir (bkz. Sprint 8)`).toBeDefined();
      expect(row?.sourceCode).toBe(descriptor.sourceCode);
      expect(row?.level).toBe(descriptor.level);
      expect(row?.category).toBe(descriptor.category);
      expect(row?.overridable).toBe(descriptor.overridable);
    }
  });

  it("DB'de registry-data.ts'te KARŞILIĞI olmayan hiçbir VAL-#### satırı yok (uydurma/bayat kayıt yok)", async () => {
    const dbAvailable = await keDbAvailable();
    if (!dbAvailable) return skipMessage("registry-db-consistency — DB yok");

    const rows = await db.select().from(validationRule);
    const knownValIds = new Set(ALL_RULE_DESCRIPTORS.map((d) => d.valId));
    const orphanRows = rows.filter((r) => !knownValIds.has(r.valId));

    expect(orphanRows.map((r) => r.valId)).toEqual([]);
  });

  it("DB'deki her satır için ÇALIŞTIRILABİLİR bir RuleFn mevcuttur (sourceCode üzerinden)", async () => {
    const dbAvailable = await keDbAvailable();
    if (!dbAvailable) return skipMessage("registry-db-consistency — DB yok");

    const rows = await db.select().from(validationRule);
    const missingFn = rows.filter((r) => !ALL_RULE_FUNCTIONS.has(r.sourceCode)).map((r) => r.sourceCode);

    expect(missingFn).toEqual([]);
  });

  it("üç yüzeyin de (registry-data, DB, rule functions) kayıt SAYISI birebir aynıdır", async () => {
    const dbAvailable = await keDbAvailable();
    if (!dbAvailable) return skipMessage("registry-db-consistency — DB yok");

    const rows = await db.select().from(validationRule);
    expect(ALL_RULE_DESCRIPTORS.length).toBe(91);
    expect(ALL_RULE_FUNCTIONS.size).toBe(91);
    expect(rows.length).toBe(91);
  });
});
