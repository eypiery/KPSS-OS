import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { auditLog, validationRule } from "@/db/schema";
import { ALL_RULE_DESCRIPTORS } from "@/domain/knowledge-engine/validation/registry-data";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { seedValidationRegistry } from "../validation-registry.seed";

/**
 * `validation_rule` seed — gerçek DB'ye karşı entegrasyon testi (Sprint 8).
 *
 * `validation_rule`, diğer test fixture'larının aksine KALICI referans
 * verisidir (Architecture §16.2 "versiyonlanmış referans verisi") — bu
 * yüzden `afterEach`te SİLİNMEZ (yalnızca kanıt için eklenen `audit_log`
 * satırı temizlenir). Seed, kasıtlı olarak İKİ KEZ çağrılır (idempotency
 * kanıtı); testler bu iki çağrının SONUCUNA karşı çalışır.
 */
describe("db/seed/knowledge-engine/validation-registry (Architecture §4.2)", () => {
  let dbAvailable = false;
  const createdAuditLogIds: string[] = [];

  beforeAll(async () => {
    dbAvailable = await keDbAvailable();
    if (!dbAvailable) return;
    // İdempotency kanıtı: iki kez çalıştır, ikinci çağrı hata FIRLATMAMALI.
    await seedValidationRegistry(db);
    await seedValidationRegistry(db);
  });

  afterAll(async () => {
    if (!dbAvailable || createdAuditLogIds.length === 0) return;
    await db.delete(auditLog).where(inArray(auditLog.id, createdAuditLogIds));
  });

  it("seedValidationRegistry dönüş değeri ALL_RULE_DESCRIPTORS uzunluğuyla eşleşir (91)", async () => {
    if (!dbAvailable) return skipMessage("validation-registry seed — DB yok");
    const result = await seedValidationRegistry(db);
    expect(result).toEqual({ seeded: ALL_RULE_DESCRIPTORS.length });
    expect(result.seeded).toBe(91);
  });

  it("SSoT'taki HER kayıt (91) DB'de aynı sourceCode/level/category/overridable ile bulunur (elle yeniden yazılmadı)", async () => {
    if (!dbAvailable) return skipMessage("validation-registry seed — DB yok");
    const rows = await db.select().from(validationRule);
    const byValId = new Map(rows.map((r) => [r.valId, r]));

    for (const descriptor of ALL_RULE_DESCRIPTORS) {
      const row = byValId.get(descriptor.valId);
      expect(row, `${descriptor.valId} DB'de bulunamadı`).toBeDefined();
      expect(row?.sourceCode).toBe(descriptor.sourceCode);
      expect(row?.level).toBe(descriptor.level);
      expect(row?.category).toBe(descriptor.category);
      expect(row?.overridable).toBe(descriptor.overridable);
    }
  });

  it("idempotent: iki kez seed edildikten sonra da tam 91 satır var (çift/duplicate satır yok)", async () => {
    if (!dbAvailable) return skipMessage("validation-registry seed — DB yok");
    const rows = await db.select().from(validationRule);
    const valIds = rows.map((r) => r.valId);
    expect(new Set(valIds).size).toBe(valIds.length); // yinelenen valId yok
    // Registry'nin kendi 91 kaydı DB'de bire bir mevcut (başka testler ek
    // satır bırakmadıysa tam eşleşir; en azından 91'i İÇERİR).
    expect(valIds.length).toBeGreaterThanOrEqual(91);
  });

  it("non-overridable küme DB'de de false (S-01, BT·nesting, M-06, M-01, AI·OC-2/GROUND/DERIV) — Validation §12.2 birebir", async () => {
    if (!dbAvailable) return skipMessage("validation-registry seed — DB yok");
    const nonOverridableSourceCodes = ["S-01", "S-02", "S-03", "S-04", "S-05", "BT · nesting", "M-06", "M-01", "AI · OC-2", "AI · GROUND", "AI · DERIV"];
    const rows = await db.select().from(validationRule).where(eq(validationRule.overridable, false));
    const bySourceCode = new Set(rows.map((r) => r.sourceCode));
    for (const code of nonOverridableSourceCodes) {
      expect(bySourceCode.has(code), `${code} overridable=false olmalı`).toBe(true);
    }
    // P2-B — yalnızca CANONICAL küme (`nonOverridableSourceCodes`) sayılır.
    // Diğer entegrasyon dosyaları (ör. governance testleri) kendi kapsamlı
    // `overridable: false` fixture satırlarını (`sourceCode: "TEST-FIXTURE"`)
    // paralel çalışırken GEÇİCİ olarak eklemiş olabilir — bunlar canonical
    // registry'nin PARÇASI değildir, toplam satır sayısına dahil edilmez.
    const canonicalNonOverridableRows = rows.filter((r) => nonOverridableSourceCodes.includes(r.sourceCode));
    expect(canonicalNonOverridableRows.length).toBe(nonOverridableSourceCodes.length);
  });

  /**
   * SPRINT 7 BULGUSUNUN DÜZELTİLDİĞİNİN KANITI: `audit_log.rule_ref` →
   * `validation_rule.val_id` FK'si, registry seed edilmeden önce GERÇEK bir
   * VAL-#### ile bile HER ZAMAN başarısız oluyordu (bkz. Sprint 7 teslim
   * raporu §7, `governance.integration.test.ts`teki eşdeğer test). Seed
   * sonrası aynı işlem BAŞARILI olmalıdır.
   */
  it("SPRINT 7 REGRESYON KANITI: seed sonrası gerçek VAL-#### ile audit_log satırı eklenebilir", async () => {
    if (!dbAvailable) return skipMessage("validation-registry seed — DB yok");
    const id = randomUUID();
    createdAuditLogIds.push(id);
    await expect(
      db.insert(auditLog).values({ id, ruleRef: "VAL-1001", actorId: randomUUID(), action: "sprint8_regression_proof" }),
    ).resolves.not.toThrow();

    const [inserted] = await db.select().from(auditLog).where(eq(auditLog.id, id));
    expect(inserted?.ruleRef).toBe("VAL-1001");
  });
});
