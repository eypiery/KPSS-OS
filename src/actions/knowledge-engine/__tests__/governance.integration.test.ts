import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { adr, auditLog, rfc, validationRule } from "@/db/schema";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import {
  advanceRfcStageCore,
  determineReleaseTypeCore,
  grantExceptionCore,
  grantOverrideCore,
  proposeRfcCore,
  recordAdrCore,
  recordAuditLogCore,
  transferOwnershipCore,
} from "../governance.core";

describe("actions/knowledge-engine/governance (Architecture §7 'governance.*')", () => {
  let dbAvailable = false;
  const createdRfcIds: string[] = [];
  const createdAdrIds: string[] = [];
  const createdAuditLogIds: string[] = [];
  // Test-izolasyonu (P2-A doğrulaması sırasında bulunan gerçek cross-file
  // hatası) — `validation_rule` KALICI/paylaşılan katalog verisidir
  // (`validation-registry.seed.integration.test.ts`nin kendi yorumu: "bu
  // yüzden afterEach'te SİLİNMEZ"). Bu dosya artık paylaşılan `VAL-1001`e
  // (başka bir dosyanın `beforeAll`ının seed etmesine BAĞIMLI, dosyalar
  // paralel/sırasız çalıştığından güvenilmez) GÜVENMİYOR — kendi, benzersiz
  // kapsamlı fixture satırını (`VAL-99xx` — canonical registry'de HİÇ
  // kullanılmayan, `registry-data.ts` ile doğrulanmış boş aralık) yaratır
  // ve child (audit_log) önce, parent (validation_rule) sonra siler.
  const createdValidationRuleIds: string[] = [];

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (createdAdrIds.length > 0) {
      await db.delete(adr).where(inArray(adr.id, createdAdrIds));
      createdAdrIds.length = 0;
    }
    if (createdAuditLogIds.length > 0) {
      await db.delete(auditLog).where(inArray(auditLog.id, createdAuditLogIds));
      createdAuditLogIds.length = 0;
    }
    if (createdRfcIds.length > 0) {
      await db.delete(rfc).where(inArray(rfc.id, createdRfcIds));
      createdRfcIds.length = 0;
    }
    // Child (audit_log, yukarıda) her zaman ÖNCE silinir — FK yönü.
    if (createdValidationRuleIds.length > 0) {
      await db.delete(validationRule).where(inArray(validationRule.valId, createdValidationRuleIds));
      createdValidationRuleIds.length = 0;
    }
  });

  it("Zod: geçersiz rule biçimi (VAL-#### değil) reddedilir", async () => {
    await expect(
      grantExceptionCore({
        rule: "not-a-val-id",
        scope: "block:x",
        reason: "test",
        approverId: randomUUID(),
        reviewDate: new Date(),
        actingAs: "governance_board",
      }),
    ).rejects.toThrow();
  });

  it("gerçek DB: RFC önerir (daima draft aşamasında başlar)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const created = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(created.id);
    expect(created.stage).toBe("draft");
  });

  it("advanceRfcStage: geçerli sıradaki geçiş IMPLEMENTATION BLOCKED fırlatır (Sprint 3 boşluğu, gizlenmez)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const created = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(created.id);
    await expect(
      advanceRfcStageCore({ rfcId: created.id, toStage: "review", actingAs: "governance_board" }),
    ).rejects.toThrow(/IMPLEMENTATION BLOCKED/);
  });

  it("advanceRfcStage: sıra dışı geçiş reddedilir (draft->decision atlama)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const created = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(created.id);
    const result = await advanceRfcStageCore({ rfcId: created.id, toStage: "decision", actingAs: "governance_board" });
    expect(result).toEqual({ ok: false, error: { reason: "invalid_stage_transition", from: "draft", to: "decision" } });
  });

  it("gerçek DB: ADR kaydeder", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const rfcCreated = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(rfcCreated.id);
    const adrCreated = await recordAdrCore({ rfcId: rfcCreated.id, actingAs: "governance_board" });
    createdAdrIds.push(adrCreated.id);
    expect(adrCreated.rfcId).toBe(rfcCreated.id);
  });

  it("grantException: HER ZAMAN IMPLEMENTATION BLOCKED (güvenlik-kritik, gizlenmez)", async () => {
    await expect(
      grantExceptionCore({
        rule: "VAL-1001",
        scope: "block:x",
        reason: "test",
        approverId: randomUUID(),
        reviewDate: new Date(),
        actingAs: "governance_board",
      }),
    ).rejects.toThrow(/IMPLEMENTATION BLOCKED/);
  });

  it("grantOverride: IMPLEMENTATION BLOCKED (gizlenmez)", async () => {
    await expect(
      grantOverrideCore({
        rule: "VAL-6003",
        scope: "block:x",
        reason: "test",
        approverId: randomUUID(),
        reviewDate: new Date(),
        actingAs: "governance_board",
      }),
    ).rejects.toThrow(/IMPLEMENTATION BLOCKED/);
  });

  it("transferOwnership: IMPLEMENTATION BLOCKED (gizlenmez)", async () => {
    await expect(
      transferOwnershipCore({
        entityRef: "concept:x",
        fromOwnerId: randomUUID(),
        toOwnerId: randomUUID(),
        actingAs: "domain_owner",
      }),
    ).rejects.toThrow(/IMPLEMENTATION BLOCKED/);
  });

  /**
   * GÜNCELLENDİ (Sprint 8): Sprint 7'de bu test `audit_log.rule_ref` →
   * `validation_rule.val_id` FK'sinin HER ZAMAN başarısız olduğunu kanıtlıyordu
   * çünkü `validation_rule` tablosu hiç seed edilmemişti (bkz. o zamanki not,
   * artık BAYAT). Sprint 8, Architecture §4.2'nin öngördüğü seed mekanizmasını
   * (`db/seed/knowledge-engine/validation-registry.seed.ts`) inşa edip GERÇEK
   * DB'ye karşı çalıştırdı — bu üç satırlık iddia artık YANLIŞ olduğundan
   * (kök neden gerçekten düzeldi), test GÜNCEL davranışı doğrular. Bu,
   * "Sprint 0-7 kodu yeniden tasarlama" yasağının ihlali DEĞİLDİR: hiçbir
   * servis/repository/domain mantığı değişmedi, yalnızca artık YANLIŞ olan
   * bir test BEKLENTİSİ, Sprint 8'in kasıtlı, onaylı düzeltmesine uyacak
   * şekilde güncellendi (bkz. Sprint 8 teslim raporu).
   */
  it("audit log: gerçek (kendi kapsamlı fixture'ı olan) bir VAL-#### ile başarıyla kaydedilir (Sprint 8 düzeltmesi + P2-A izolasyon düzeltmesi)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const valId = `VAL-99${String(Math.floor(Math.random() * 90) + 10)}`; // VAL-9910..VAL-9999, canonical registry'de boş aralık
    await db.insert(validationRule).values({
      valId,
      sourceCode: "TEST-FIXTURE",
      level: "L9_GOVERNANCE",
      category: "informational",
      overridable: true,
    });
    createdValidationRuleIds.push(valId);

    const entry = await recordAuditLogCore({ ruleRef: valId, actorId: randomUUID(), action: "test_action" });
    createdAuditLogIds.push(entry.id);
    expect(entry.ruleRef).toBe(valId);
  });

  it("determineReleaseType: boş fan-out -> independent, aksi -> coordinated (§17.1)", async () => {
    expect(await determineReleaseTypeCore({ fanOutScope: [] })).toBe("independent");
    expect(await determineReleaseTypeCore({ fanOutScope: ["block:a"] })).toBe("coordinated");
  });
});
