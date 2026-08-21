import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import {
  adr,
  auditLog,
  exceptionRecord,
  overrideRecord,
  reviewRecord,
  rfc,
  validationResult,
  validationRule,
} from "@/db/schema";
import {
  AdrId,
  AuditLogId,
  ExceptionRecordId,
  OverrideRecordId,
  ReviewRecordId,
  RfcId,
  UserId,
  ValidationResultId,
} from "@/domain/knowledge-engine/shared/ids";
import { DrizzleGovernanceRepository } from "../governance.repository";
import { DrizzleReviewRepository } from "../review.repository";
import { DrizzleValidationResultRepository } from "../validation-result.repository";
import type { ValidationResultRepository } from "../../validation-result.repository";
import { allocateTestValId, keDbAvailable, skipMessage } from "./ke-test-db";

// Frozen arayüz tipiyle tutulur — gerçek bir çağıranın (gelecekteki
// ValidationService) göreceği tam sözleşmeyi (3 parametreli `persist`)
// sergilemek için.
const validationRepo: ValidationResultRepository = new DrizzleValidationResultRepository();
const reviewRepo = new DrizzleReviewRepository();
const governanceRepo = new DrizzleGovernanceRepository();

let dbAvailable = false;
const createdValIds: string[] = [];
const createdValidationResultIds: string[] = [];
const createdValidationResultEntityRefs: string[] = [];
const createdReviewRecordIds: string[] = [];
const createdRfcIds: string[] = [];
const createdAdrIds: string[] = [];
const createdExceptionIds: string[] = [];
const createdOverrideIds: string[] = [];
const createdAuditLogIds: string[] = [];

/**
 * `sourceCode` KASITLI OLARAK "TEST-FIXTURE" (canonical bir sourceCode
 * DEĞİL, ör. "S-01" değil): `validation-registry.seed.integration.test.ts`
 * canonical sourceCode'ları SAYAR — bu fixture paralel çalışırken canonical
 * bir sourceCode'u taklit ederse o testte flaky bir sayım hatası üretirdi
 * (ampirik olarak keşfedildi, P2-B).
 */
async function seedValidationRule(valId: string): Promise<void> {
  createdValIds.push(valId);
  await db.insert(validationRule).values({
    valId,
    sourceCode: "TEST-FIXTURE",
    level: "L1_SYNTAX",
    category: "mandatory",
    overridable: false,
  });
}

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable) return;
  if (createdValidationResultIds.length > 0) {
    await db.delete(validationResult).where(inArray(validationResult.id, createdValidationResultIds));
    createdValidationResultIds.length = 0;
  }
  if (createdValidationResultEntityRefs.length > 0) {
    // `persist` kendi id'sini üretir (frozen imza id döndürmez) — temizlik entity_ref üzerinden.
    await db.delete(validationResult).where(inArray(validationResult.entityRef, createdValidationResultEntityRefs));
    createdValidationResultEntityRefs.length = 0;
  }
  if (createdReviewRecordIds.length > 0) {
    await db.delete(reviewRecord).where(inArray(reviewRecord.id, createdReviewRecordIds));
    createdReviewRecordIds.length = 0;
  }
  if (createdAdrIds.length > 0) {
    await db.delete(adr).where(inArray(adr.id, createdAdrIds));
    createdAdrIds.length = 0;
  }
  if (createdRfcIds.length > 0) {
    await db.delete(rfc).where(inArray(rfc.id, createdRfcIds));
    createdRfcIds.length = 0;
  }
  if (createdExceptionIds.length > 0) {
    await db.delete(exceptionRecord).where(inArray(exceptionRecord.id, createdExceptionIds));
    createdExceptionIds.length = 0;
  }
  if (createdOverrideIds.length > 0) {
    await db.delete(overrideRecord).where(inArray(overrideRecord.id, createdOverrideIds));
    createdOverrideIds.length = 0;
  }
  if (createdAuditLogIds.length > 0) {
    await db.delete(auditLog).where(inArray(auditLog.id, createdAuditLogIds));
    createdAuditLogIds.length = 0;
  }
  if (createdValIds.length > 0) {
    await db.delete(validationRule).where(inArray(validationRule.valId, createdValIds));
    createdValIds.length = 0;
  }
});

describe("DrizzleValidationResultRepository", () => {
  it("findById: violated_codes[]/loci[] validation_rule ile eşleştirilip level/category yeniden kurulur", async () => {
    if (!dbAvailable) return skipMessage("ValidationResultRepository findById enrichment");
    const valId = `VAL-1${String(Math.floor(Math.random() * 900) + 100)}`;
    await seedValidationRule(valId);

    const id = randomUUID();
    createdValidationResultIds.push(id);
    await db.insert(validationResult).values({
      id,
      entityRef: `block:${randomUUID()}`,
      version: "1.0.0",
      overall: "fail",
      violatedCodes: [valId],
      loci: ["body.title"],
      registryVersion: "1.0.0",
    });

    const found = await validationRepo.findById(ValidationResultId(id));
    expect(found).toMatchObject({
      kind: "fail",
      registryVersion: "1.0.0",
      notEvaluated: [],
      violations: [{ code: valId, locus: "body.title", level: "L1_SYNTAX", category: "mandatory" }],
    });
  });

  it("findLatestForEntity: EN SON EKLENEN satırı döner — sıralama `seq` (ekleme sırası) üzerindendir, `version` üzerinden DEĞİL (Final Audit Finding 1)", async () => {
    if (!dbAvailable) return skipMessage("ValidationResultRepository findLatestForEntity seq");
    const valId = `VAL-2${String(Math.floor(Math.random() * 900) + 100)}`;
    await seedValidationRule(valId);
    const entityRef = `fact_node:${randomUUID()}`;

    // Ayırt edici kurulum: ÖNCE yüksek version ("2.0.0"), SONRA düşük version
    // ("1.0.0") eklenir. `seq` ekleme sırasını izlediğinden en son eklenen
    // (düşük version'lı) satır dönmelidir. Eski BOZUK `version DESC` sıralaması
    // "2.0.0"yı (ilk eklenen) döndürürdü — bu test tam olarak o regresyonu
    // yakalar (iki AYRI insert, seq sırasını kesinleştirir).
    const idFirst = randomUUID();
    const idSecond = randomUUID();
    createdValidationResultIds.push(idFirst, idSecond);
    await db.insert(validationResult).values({
      id: idFirst, entityRef, version: "2.0.0", overall: "pass", violatedCodes: [], loci: [], registryVersion: "1.0.0",
    });
    await db.insert(validationResult).values({
      id: idSecond, entityRef, version: "1.0.0", overall: "warn", violatedCodes: [valId], loci: ["x"], registryVersion: "1.1.0",
    });

    const latest = await validationRepo.findLatestForEntity(entityRef);
    // En son eklenen (idSecond) = "warn"/"1.1.0". `version DESC` olsaydı
    // "2.0.0" (idFirst, "pass"/"1.0.0") dönerdi.
    expect(latest?.kind).toBe("warn");
    expect(latest?.registryVersion).toBe("1.1.0");
  });

  it("findLatestForEntity: TÜM satırların version'ı NULL olsa bile (persist'in gerçek durumu) deterministik olarak son persist'i döner (Final Audit Finding 1)", async () => {
    if (!dbAvailable) return skipMessage("ValidationResultRepository findLatestForEntity null-version");
    const entityRef = `block:${randomUUID()}`;
    createdValidationResultEntityRefs.push(entityRef);

    // İki gerçek persist — ikisi de version=null yazar (frozen sözleşme içerik
    // sürümü taşımaz). `version DESC` bu durumda TANIMSIZ olurdu (iki NULL,
    // ikincil anahtar yok); `seq DESC` deterministik olarak İKİNCİ persist'i verir.
    await validationRepo.persist(entityRef, { kind: "pass", violations: [], notEvaluated: [], registryVersion: "1.0.0" });
    await validationRepo.persist(entityRef, { kind: "fail", violations: [], notEvaluated: [], registryVersion: "2.0.0" });

    const latest = await validationRepo.findLatestForEntity(entityRef);
    expect(latest?.kind).toBe("fail");
    expect(latest?.registryVersion).toBe("2.0.0");
  });

  it("persist: gerçek yazım + findLatestForEntity ile geri-okuma round-trip'i (eski Sprint 2 blocker'ı migration 0012 ile çözüldü; version=null — içerik sürümü frozen sözleşmede taşınmaz)", async () => {
    if (!dbAvailable) return skipMessage("ValidationResultRepository persist round-trip");
    const valId = `VAL-1${String(Math.floor(Math.random() * 900) + 100)}`;
    await seedValidationRule(valId);
    const entityRef = `block:${randomUUID()}`;
    createdValidationResultEntityRefs.push(entityRef);

    await validationRepo.persist(entityRef, {
      kind: "warn",
      violations: [{ code: valId, level: "L1_SYNTAX", category: "mandatory", locus: "body.x" }],
      notEvaluated: [],
      registryVersion: "1.0.0",
    });

    // Geri-okuma, level/category'yi violated_codes[] → validation_rule
    // eşlemesiyle YENİDEN kurar (persist bunları çoğaltmaz — SSoT).
    const readBack = await validationRepo.findLatestForEntity(entityRef);
    expect(readBack).toMatchObject({
      kind: "warn",
      registryVersion: "1.0.0",
      violations: [{ code: valId, locus: "body.x", level: "L1_SYNTAX", category: "mandatory" }],
    });
  });
});

describe("DrizzleReviewRepository", () => {
  it("append + findById + listForContent zamana göre sıralı", async () => {
    if (!dbAvailable) return skipMessage("ReviewRepository CRUD");
    const contentRef = `block:${randomUUID()}`;
    const reviewerId = UserId(randomUUID());
    const first = {
      id: ReviewRecordId(randomUUID()),
      contentRef,
      contentVersion: "1.0.0",
      reviewerId,
      outcome: "rework" as const,
      violatedCodes: ["VAL-1001"],
      ruleVersions: "1.0.0",
      createdAt: new Date(Date.now() - 1000),
    };
    const second = {
      id: ReviewRecordId(randomUUID()),
      contentRef,
      contentVersion: "1.0.1",
      reviewerId,
      outcome: "approve" as const,
      violatedCodes: [] as readonly string[],
      ruleVersions: "1.0.0",
      createdAt: new Date(),
    };
    createdReviewRecordIds.push(first.id, second.id);
    await reviewRepo.append(first);
    await reviewRepo.append(second);

    expect((await reviewRepo.findById(first.id))?.outcome).toBe("rework");
    const list = await reviewRepo.listForContent(contentRef);
    expect(list.map((r) => r.outcome)).toEqual(["rework", "approve"]);
  });
});

describe("DrizzleGovernanceRepository", () => {
  it("rfc/adr: appendRfc + findRfcById, appendAdr + findAdrById (rfc_id FK)", async () => {
    if (!dbAvailable) return skipMessage("GovernanceRepository rfc/adr");
    const rfcEntity = { id: RfcId(randomUUID()), stage: "draft" as const, proposedBy: UserId(randomUUID()), createdAt: new Date() };
    createdRfcIds.push(rfcEntity.id);
    await governanceRepo.appendRfc(rfcEntity);
    expect((await governanceRepo.findRfcById(rfcEntity.id))?.stage).toBe("draft");

    const adrEntity = { id: AdrId(randomUUID()), rfcId: rfcEntity.id, createdAt: new Date() };
    createdAdrIds.push(adrEntity.id);
    await governanceRepo.appendAdr(adrEntity);
    expect((await governanceRepo.findAdrById(adrEntity.id))?.rfcId).toBe(rfcEntity.id);
  });

  it("updateRfcStage: rfc.stage kalıcı kılınır, diğer alanlar değişmez (P2-B)", async () => {
    if (!dbAvailable) return skipMessage("GovernanceRepository updateRfcStage");
    const rfcEntity = { id: RfcId(randomUUID()), stage: "draft" as const, proposedBy: UserId(randomUUID()), createdAt: new Date() };
    createdRfcIds.push(rfcEntity.id);
    await governanceRepo.appendRfc(rfcEntity);

    const applied = await governanceRepo.updateRfcStage(rfcEntity.id, "draft", "review");
    expect(applied).toBe(true);
    const updated = await governanceRepo.findRfcById(rfcEntity.id);
    expect(updated?.stage).toBe("review");
    expect(updated?.proposedBy).toBe(rfcEntity.proposedBy);
  });

  it("updateRfcStage: expectedStage güncel stage ile eşleşmezse hiçbir satır değişmez, false döner (P2-B.1)", async () => {
    if (!dbAvailable) return skipMessage("GovernanceRepository updateRfcStage stale");
    const rfcEntity = { id: RfcId(randomUUID()), stage: "draft" as const, proposedBy: UserId(randomUUID()), createdAt: new Date() };
    createdRfcIds.push(rfcEntity.id);
    await governanceRepo.appendRfc(rfcEntity);

    const applied = await governanceRepo.updateRfcStage(rfcEntity.id, "review", "consistency_check");
    expect(applied).toBe(false);
    const unchanged = await governanceRepo.findRfcById(rfcEntity.id);
    expect(unchanged?.stage).toBe("draft");
  });

  it("findValidationRuleOverridable: mevcut kural için doğru boolean, var olmayan için null (P2-B)", async () => {
    if (!dbAvailable) return skipMessage("GovernanceRepository findValidationRuleOverridable");
    const overridableId = allocateTestValId();
    createdValIds.push(overridableId);
    await db.insert(validationRule).values({
      valId: overridableId,
      sourceCode: "TEST-FIXTURE",
      level: "L9_GOVERNANCE",
      category: "informational",
      overridable: true,
    });

    const nonOverridableId = allocateTestValId();
    await seedValidationRule(nonOverridableId); // seedValidationRule -> overridable: false

    expect(await governanceRepo.findValidationRuleOverridable(overridableId)).toBe(true);
    expect(await governanceRepo.findValidationRuleOverridable(nonOverridableId)).toBe(false);
    // Bu testte hiç YARATILMAYAN, canonical registry'de de boş olan bir VAL-9xxx — bulunamama yolu.
    expect(await governanceRepo.findValidationRuleOverridable("VAL-9777")).toBeNull();
  });

  it("exception/override/audit-log: validation_rule.val_id FK üzerinden append + find", async () => {
    if (!dbAvailable) return skipMessage("GovernanceRepository exception/override/audit");
    const valId = `VAL-9${String(Math.floor(Math.random() * 900) + 100)}`;
    await seedValidationRule(valId);
    const approverId = UserId(randomUUID());

    const exception = {
      id: ExceptionRecordId(randomUUID()),
      rule: valId,
      scope: "block:*",
      reason: "test istisnası",
      approverId,
      reviewDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    };
    createdExceptionIds.push(exception.id);
    await governanceRepo.appendException(exception);
    expect((await governanceRepo.findExceptionById(exception.id))?.rule).toBe(valId);

    const override = { ...exception, id: OverrideRecordId(randomUUID()) };
    createdOverrideIds.push(override.id);
    await governanceRepo.appendOverride(override);
    expect((await governanceRepo.findOverrideById(override.id))?.rule).toBe(valId);

    const auditEntry = { id: AuditLogId(randomUUID()), ruleRef: valId, actorId: approverId, action: "test-action", createdAt: new Date() };
    createdAuditLogIds.push(auditEntry.id);
    await governanceRepo.appendAuditLog(auditEntry);
    expect((await governanceRepo.listAuditLogByRuleRef(valId)).map((a) => a.id)).toContain(auditEntry.id);
    expect((await governanceRepo.findAuditLogById(auditEntry.id))?.action).toBe("test-action");
  });

  it("constraint ihlali: var olmayan rule (VAL-####) için exception eklenemez (FK)", async () => {
    if (!dbAvailable) return skipMessage("GovernanceRepository exception FK constraint");
    const exception = {
      id: ExceptionRecordId(randomUUID()),
      rule: "VAL-9999",
      scope: "block:*",
      reason: "yok",
      approverId: UserId(randomUUID()),
      reviewDate: new Date(Date.now() + 1000),
    };
    await expect(governanceRepo.appendException(exception)).rejects.toThrow();
  });

  it("grantException atomikliği (gerçek DB): audit_log yazımı BAŞARISIZ olursa exception_record de rollback edilir, hiçbiri kalıcı olmaz (P2-B.1)", async () => {
    if (!dbAvailable) return skipMessage("GovernanceRepository grantException atomicity");
    const valId = `VAL-9${String(Math.floor(Math.random() * 900) + 100)}`;
    await seedValidationRule(valId);

    const exceptionId = ExceptionRecordId(randomUUID());
    createdExceptionIds.push(exceptionId);
    // Bilerek ÖNCEDEN gerçek bir audit_log satırı yazıyoruz: transaction
    // içindeki İKİNCİ appendAuditLog çağrısı (grantException'ın kendi audit
    // adımını taklit eder) AYNI id ile insert denediğinde birincil anahtar
    // (PK) ihlali GERÇEKTEN oluşur — şema değişikliği gerektirmeyen,
    // deterministik bir başarısızlık mekanizması.
    const collidingAuditId = AuditLogId(randomUUID());
    createdAuditLogIds.push(collidingAuditId);
    await governanceRepo.appendAuditLog({
      id: collidingAuditId,
      ruleRef: valId,
      actorId: UserId(randomUUID()),
      action: "pre-existing",
      createdAt: new Date(),
    });

    await expect(
      db.transaction(async (tx) => {
        await governanceRepo.appendException(
          { id: exceptionId, rule: valId, scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
          tx,
        );
        await governanceRepo.appendAuditLog(
          { id: collidingAuditId, ruleRef: valId, actorId: UserId(randomUUID()), action: "grant_exception", createdAt: new Date() },
          tx,
        );
      }),
    ).rejects.toThrow();

    // Rollback KANITI: appendException tek başına kalıcı OLURDU — ama
    // transaction'ın TAMAMI geri alındığı için exception kaydı da YOK.
    expect(await governanceRepo.findExceptionById(exceptionId)).toBeNull();
  });

  it("grantOverride atomikliği (gerçek DB): audit_log yazımı BAŞARISIZ olursa override_record de rollback edilir, hiçbiri kalıcı olmaz (P2-B.1)", async () => {
    if (!dbAvailable) return skipMessage("GovernanceRepository grantOverride atomicity");
    const valId = `VAL-9${String(Math.floor(Math.random() * 900) + 100)}`;
    await seedValidationRule(valId);

    const overrideId = OverrideRecordId(randomUUID());
    createdOverrideIds.push(overrideId);
    const collidingAuditId = AuditLogId(randomUUID());
    createdAuditLogIds.push(collidingAuditId);
    await governanceRepo.appendAuditLog({
      id: collidingAuditId,
      ruleRef: valId,
      actorId: UserId(randomUUID()),
      action: "pre-existing",
      createdAt: new Date(),
    });

    await expect(
      db.transaction(async (tx) => {
        await governanceRepo.appendOverride(
          { id: overrideId, rule: valId, scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
          tx,
        );
        await governanceRepo.appendAuditLog(
          { id: collidingAuditId, ruleRef: valId, actorId: UserId(randomUUID()), action: "grant_override", createdAt: new Date() },
          tx,
        );
      }),
    ).rejects.toThrow();

    expect(await governanceRepo.findOverrideById(overrideId)).toBeNull();
  });

  it("updateRfcStage eşzamanlılık (gerçek DB): iki eşzamanlı koşullu yazımdan yalnızca biri kazanır, DB durumu bozulmaz (P2-B.1)", async () => {
    if (!dbAvailable) return skipMessage("GovernanceRepository updateRfcStage concurrency");
    const rfcEntity = { id: RfcId(randomUUID()), stage: "draft" as const, proposedBy: UserId(randomUUID()), createdAt: new Date() };
    createdRfcIds.push(rfcEntity.id);
    await governanceRepo.appendRfc(rfcEntity);

    // İki istek AYNI beklenen başlangıç aşamasından ("draft") AYNI hedefe
    // ("review") geçmeye çalışır — gerçek Postgres bağlantı havuzu üzerinden
    // GERÇEKTEN eşzamanlı gönderilir (Promise.all — uydurma sleep YOK).
    // Satır seviyesi kilitleme bunları doğal olarak serileştirir: yalnızca
    // biri 1 satır etkiler (`true`), diğeri 0 satır bulur (`false`).
    const [r1, r2] = await Promise.all([
      governanceRepo.updateRfcStage(rfcEntity.id, "draft", "review"),
      governanceRepo.updateRfcStage(rfcEntity.id, "draft", "review"),
    ]);

    expect([r1, r2].sort()).toEqual([false, true]);
    const final = await governanceRepo.findRfcById(rfcEntity.id);
    expect(final?.stage).toBe("review");
  });
});
