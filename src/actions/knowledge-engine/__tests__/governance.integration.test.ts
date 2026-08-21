import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { adr, auditLog, exceptionRecord, overrideRecord, rfc, validationRule } from "@/db/schema";
import { allocateTestValId, keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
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

  /** Benzersiz, kapsamlı bir `VAL-9xxx` fixture'ı yaratır ve izler (allocateTestValId — paylaşılan, çarpışmaya-dayanıklı üretici). */
  async function createFixtureRule(overridable: boolean): Promise<string> {
    const valId = allocateTestValId();
    await db.insert(validationRule).values({
      valId,
      sourceCode: "TEST-FIXTURE",
      level: "L9_GOVERNANCE",
      category: "informational",
      overridable,
    });
    createdValidationRuleIds.push(valId);
    return valId;
  }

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
    // P2-B — grantException/grantOverride artık YAN ETKİ olarak audit_log
    // + exception_record/override_record satırları da yaratır (`rule`/
    // `rule_ref` ile validation_rule'e FK). Bunlar tek tek ID izlenmez —
    // hepsi bu dosyanın YARATTIĞI (createdValidationRuleIds) fixture
    // kurallarına AİT olduğundan, parent'tan ÖNCE, rule kapsamıyla scoped
    // silinir (broad/tüm-tablo silme DEĞİL — yalnızca bu testlerin
    // sahiplendiği val_id'lere referans veren satırlar).
    if (createdValidationRuleIds.length > 0) {
      await db.delete(auditLog).where(inArray(auditLog.ruleRef, createdValidationRuleIds));
      await db.delete(exceptionRecord).where(inArray(exceptionRecord.rule, createdValidationRuleIds));
      await db.delete(overrideRecord).where(inArray(overrideRecord.rule, createdValidationRuleIds));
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

  it("advanceRfcStage: geçerli sıradaki geçiş başarıyla kalıcı kılınır (P2-B — Sprint 3 boşluğu kapatıldı)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const created = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(created.id);
    const result = await advanceRfcStageCore({ rfcId: created.id, toStage: "review", actingAs: "governance_board" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.stage).toBe("review");
      expect(result.value.id).toBe(created.id);
    }
  });

  it("advanceRfcStage: sıra dışı geçiş reddedilir (draft->decision atlama)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const created = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(created.id);
    const result = await advanceRfcStageCore({ rfcId: created.id, toStage: "decision", actingAs: "governance_board" });
    expect(result).toEqual({ ok: false, error: { reason: "invalid_stage_transition", from: "draft", to: "decision" } });
  });

  it("advanceRfcStage eşzamanlılık (gerçek DB): iki eşzamanlı geçiş isteğinden yalnızca biri kazanır, kaybeden stale/invalid ile reddedilir, DB bozulmaz (P2-B.1)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const created = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(created.id);

    // AYNI "draft" başlangıç durumundan AYNI hedefe ("review") iki eşzamanlı
    // istek — gerçek Postgres bağlantı havuzu üzerinden Promise.all ile
    // GERÇEKTEN eşzamanlı gönderilir (uydurma sleep YOK).
    //
    // Kaybedenin ret nedeni ZAMANLAMAYA bağlı olarak İKİ farklı ama İKİSİ DE
    // GÜVENLİ şekilde ortaya çıkabilir (ampirik olarak gözlemlendi):
    //   - "stale_state": kaybeden `findRfcById`i kazanan COMMIT etmeden ÖNCE
    //     okur ("draft" görür, geçişi geçerli doğrular) ama koşullu yazımı
    //     (`updateRfcStage`) kazanan zaten commit ettiği için 0 satır etkiler.
    //   - "invalid_stage_transition": kaybeden `findRfcById`i kazanan COMMIT
    //     ettikten SONRA okur (artık "review" görür) — "review"→"review" sıra
    //     dışı bir geçiş olduğu için doğrulama adımında reddedilir.
    // Her iki durumda da kritik güvenlik değişmezi AYNI: tam olarak BİR
    // yazıcı kazanır, DB durumu asla sessizce üzerine yazılmaz/bozulmaz.
    const [r1, r2] = await Promise.all([
      advanceRfcStageCore({ rfcId: created.id, toStage: "review", actingAs: "governance_board" }),
      advanceRfcStageCore({ rfcId: created.id, toStage: "review", actingAs: "governance_board" }),
    ]);

    const results = [r1, r2];
    const wins = results.filter((r) => r.ok);
    const losses = results.filter((r) => !r.ok);
    expect(wins).toHaveLength(1);
    expect(losses).toHaveLength(1);
    const lossReason = !losses[0]?.ok ? losses[0].error.reason : undefined;
    expect(["stale_state", "invalid_stage_transition"]).toContain(lossReason);

    const finalRows = await db.select({ stage: rfc.stage }).from(rfc).where(eq(rfc.id, created.id)).limit(1);
    expect(finalRows[0]?.stage).toBe("review");
  });

  it("gerçek DB: ADR kaydeder", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const rfcCreated = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(rfcCreated.id);
    const adrCreated = await recordAdrCore({ rfcId: rfcCreated.id, actingAs: "governance_board" });
    createdAdrIds.push(adrCreated.id);
    expect(adrCreated.rfcId).toBe(rfcCreated.id);
  });

  it("grantException: overridable kural için başarıyla verilir + audit log yazılır (P2-B)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const valId = await createFixtureRule(true);
    const approverId = randomUUID();
    const result = await grantExceptionCore({
      rule: valId,
      scope: "block:x",
      reason: "test",
      approverId,
      reviewDate: new Date(),
      actingAs: "governance_board",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.rule).toBe(valId);
      expect(result.value.approverId).toBe(approverId);
      const auditRows = await db.select().from(auditLog).where(inArray(auditLog.ruleRef, [valId]));
      createdAuditLogIds.push(...auditRows.map((r) => r.id));
      expect(auditRows.some((r) => r.action === "grant_exception")).toBe(true);
    }
  });

  it("grantException: non-overridable kural reddedilir (Validation §12.2.1, güvenlik-kritik)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const valId = await createFixtureRule(false);
    const result = await grantExceptionCore({
      rule: valId,
      scope: "block:x",
      reason: "test",
      approverId: randomUUID(),
      reviewDate: new Date(),
      actingAs: "governance_board",
    });
    expect(result).toEqual({ ok: false, error: { reason: "non_overridable_rule", rule: valId } });
  });

  it("grantException: var olmayan kural reddedilir (sessizce onaylanmaz)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const result = await grantExceptionCore({
      rule: "VAL-9999",
      scope: "block:x",
      reason: "test",
      approverId: randomUUID(),
      reviewDate: new Date(),
      actingAs: "governance_board",
    });
    // VAL-9999 bu testte fixture olarak YARATILMADI — bulunamama yolu.
    expect(result).toEqual({ ok: false, error: { reason: "rule_not_found", rule: "VAL-9999" } });
  });

  it("grantOverride: overridable kural için başarıyla verilir + audit log yazılır (P2-B)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const valId = await createFixtureRule(true);
    const approverId = randomUUID();
    const created = await grantOverrideCore({
      rule: valId,
      scope: "block:x",
      reason: "test",
      approverId,
      reviewDate: new Date(),
      actingAs: "governance_board",
    });
    expect(created.rule).toBe(valId);
    expect(created.approverId).toBe(approverId);
    const auditRows = await db.select().from(auditLog).where(inArray(auditLog.ruleRef, [valId]));
    createdAuditLogIds.push(...auditRows.map((r) => r.id));
    expect(auditRows.some((r) => r.action === "grant_override")).toBe(true);
  });

  it("grantOverride: non-overridable kural THROW eder (frozen dönüş tipi Result sarmalamaz)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const valId = await createFixtureRule(false);
    await expect(
      grantOverrideCore({
        rule: valId,
        scope: "block:x",
        reason: "test",
        approverId: randomUUID(),
        reviewDate: new Date(),
        actingAs: "governance_board",
      }),
    ).rejects.toThrow(/non-overridable/);
  });

  it("transferOwnership: KASITLI OLARAK hâlâ IMPLEMENTATION BLOCKED (P2-B — entityRef routing + jenerik/haleftiyet uyumsuzluğu, gizlenmez)", async () => {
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
    const valId = await createFixtureRule(true);
    const entry = await recordAuditLogCore({ ruleRef: valId, actorId: randomUUID(), action: "test_action" });
    createdAuditLogIds.push(entry.id);
    expect(entry.ruleRef).toBe(valId);
  });

  it("determineReleaseType: boş fan-out -> independent, aksi -> coordinated (§17.1)", async () => {
    expect(await determineReleaseTypeCore({ fanOutScope: [] })).toBe("independent");
    expect(await determineReleaseTypeCore({ fanOutScope: ["block:a"] })).toBe("coordinated");
  });
});
