import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import {
  adr,
  auditLog,
  block,
  blockConcept,
  blockLearningObjective,
  concept,
  exceptionRecord,
  learningObjective,
  overrideRecord,
  reviewRecord,
  rfc,
  validationRule,
} from "@/db/schema";
import { ConceptId, LearningObjectiveId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { isErr, isOk } from "@/domain/knowledge-engine/shared/result";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { createTestWiring } from "./wiring";

const wiring = createTestWiring();
let dbAvailable = false;
const createdBlockIds: string[] = [];
const createdConceptIds: string[] = [];
const createdLoIds: string[] = [];
const createdReviewRecordIds: string[] = [];
const createdRfcIds: string[] = [];
const createdAdrIds: string[] = [];
const createdAuditLogIds: string[] = [];
const createdValIds: string[] = [];

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable) return;
  if (createdReviewRecordIds.length > 0) {
    await db.delete(reviewRecord).where(inArray(reviewRecord.id, createdReviewRecordIds));
    createdReviewRecordIds.length = 0;
  }
  if (createdBlockIds.length > 0) {
    await db.delete(blockLearningObjective).where(inArray(blockLearningObjective.blockId, createdBlockIds));
    await db.delete(blockConcept).where(inArray(blockConcept.blockId, createdBlockIds));
    await db.delete(block).where(inArray(block.id, createdBlockIds));
    createdBlockIds.length = 0;
  }
  if (createdLoIds.length > 0) {
    await db.delete(learningObjective).where(inArray(learningObjective.id, createdLoIds));
    createdLoIds.length = 0;
  }
  if (createdConceptIds.length > 0) {
    await db.delete(concept).where(inArray(concept.id, createdConceptIds));
    createdConceptIds.length = 0;
  }
  if (createdAdrIds.length > 0) {
    await db.delete(adr).where(inArray(adr.id, createdAdrIds));
    createdAdrIds.length = 0;
  }
  if (createdRfcIds.length > 0) {
    await db.delete(rfc).where(inArray(rfc.id, createdRfcIds));
    createdRfcIds.length = 0;
  }
  if (createdAuditLogIds.length > 0) {
    await db.delete(auditLog).where(inArray(auditLog.id, createdAuditLogIds));
    createdAuditLogIds.length = 0;
  }
  // `validation_rule` en son silinir — `audit_log.rule_ref`/`exception_record.
  // rule`/`override_record.rule` FK'leri hâlâ referans verdiği sürece
  // silinemez (Sprint 2'deki aynı desen). P2-B — grantException/
  // grantOverride artık YAN ETKİ olarak audit_log + exception_record/
  // override_record satırları da yaratır; hepsi bu dosyanın sahiplendiği
  // (createdValIds) fixture kurallarına ait olduğundan rule-kapsamlı silinir.
  if (createdValIds.length > 0) {
    await db.delete(auditLog).where(inArray(auditLog.ruleRef, createdValIds));
    await db.delete(exceptionRecord).where(inArray(exceptionRecord.rule, createdValIds));
    await db.delete(overrideRecord).where(inArray(overrideRecord.rule, createdValIds));
    await db.delete(validationRule).where(inArray(validationRule.valId, createdValIds));
    createdValIds.length = 0;
  }
});

describe("DrizzleReviewService", () => {
  it("assertEntry: LO/Concept bağı olmayan blok için EN-3 dahil çoğu kriter FAIL döner", async () => {
    if (!dbAvailable) return skipMessage("ReviewService.assertEntry no bonds");
    const b = await wiring.services.blockService.create(
      {
        type: "definition",
        plane: "knowledge",
        subject: "matematik",
        status: "draft",
        scope: "KPSS/tr-TR",
        supportsRef: null,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
      },
      "author",
    );
    if (!isOk(b)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(b.value.id);

    const gate = await wiring.services.reviewService.assertEntry(`block:${b.value.id}`);
    expect(gate.passed).toBe(false);
    expect(gate.failedCriteria).toContain("EN-3");
  });

  it("assertEntry: LO+Concept bağı olan blok için EN-3 GEÇER (diğerleri hâlâ FAIL — Validation Engine yok)", async () => {
    if (!dbAvailable) return skipMessage("ReviewService.assertEntry with bonds");
    const conceptId = randomUUID();
    createdConceptIds.push(conceptId);
    await db.insert(concept).values({
      id: conceptId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `Test Kavram ${randomUUID()}`,
      shortDefinition: "Test.",
      subject: "matematik",
      lifecycleStatus: "draft",
    });
    const loId = randomUUID();
    createdLoIds.push(loId);
    await db.insert(learningObjective).values({
      id: loId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actionVerb: "hesaplar",
      conceptId,
      criterion: "Test kriteri.",
    });

    const b = await wiring.services.blockService.create(
      {
        type: "definition",
        plane: "knowledge",
        subject: "matematik",
        status: "draft",
        scope: "KPSS/tr-TR",
        supportsRef: null,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
      },
      "author",
    );
    if (!isOk(b)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(b.value.id);
    await wiring.repos.blockRepo.linkLearningObjective({ blockId: b.value.id, learningObjectiveId: LearningObjectiveId(loId) });
    await wiring.repos.blockRepo.linkConcept({ blockId: b.value.id, conceptId: ConceptId(conceptId) });

    const gate = await wiring.services.reviewService.assertEntry(`block:${b.value.id}`);
    expect(gate.failedCriteria).not.toContain("EN-3");
    expect(gate.passed).toBe(false); // EN-1/2/5/6/7 hâlâ doğrulanamaz
  });

  it("assertExit: bu sprintte her zaman fail-closed döner (Validation Engine/DoD/AI yok)", async () => {
    if (!dbAvailable) return skipMessage("ReviewService.assertExit");
    const gate = await wiring.services.reviewService.assertExit("block:x");
    expect(gate.passed).toBe(false);
    expect(gate.failedCriteria.length).toBe(7);
  });

  it("submitOutcome: exit gate geçmediğinden HER ZAMAN reddedilir (bu sprintin doğal sonucu)", async () => {
    if (!dbAvailable) return skipMessage("ReviewService.submitOutcome rejected");
    const result = await wiring.services.reviewService.submitOutcome(
      {
        contentRef: "block:x",
        contentVersion: "1.0.0",
        reviewerId: UserId(randomUUID()),
        outcome: "approve",
        violatedCodes: [],
        ruleVersions: "1.0.0",
      },
      "reviewer",
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.reason).toBe("exit_gate_not_passed");
  });

  it("outcomeToNextStatus: approve->published, rework->draft, reject->rejected", () => {
    expect(wiring.services.reviewService.outcomeToNextStatus("approve")).toBe("published");
    expect(wiring.services.reviewService.outcomeToNextStatus("rework")).toBe("draft");
    expect(wiring.services.reviewService.outcomeToNextStatus("reject")).toBe("rejected");
  });

  it("openSourceDefectEscalation: hata fırlatmaz (yalnızca log — kalıcı tablo yok)", async () => {
    await expect(
      wiring.services.reviewService.openSourceDefectEscalation(
        { contentRef: "block:x", reason: "kaynak yanlış", escalatedTo: "domain_owner" },
        "reviewer",
      ),
    ).resolves.toBeUndefined();
  });
});

describe("DrizzleGovernanceService", () => {
  it("proposeRfc: draft aşamasıyla başlar; recordAdr rfc_id FK ile ilişkilendirilir", async () => {
    if (!dbAvailable) return skipMessage("GovernanceService.proposeRfc+recordAdr");
    const rfcEntity = await wiring.services.governanceService.proposeRfc({ proposedBy: UserId(randomUUID()) }, "governance_board");
    createdRfcIds.push(rfcEntity.id);
    expect(rfcEntity.stage).toBe("draft");

    const adrEntity = await wiring.services.governanceService.recordAdr({ rfcId: rfcEntity.id }, "governance_board");
    createdAdrIds.push(adrEntity.id);
    expect(adrEntity.rfcId).toBe(rfcEntity.id);
  });

  it("advanceRfcStage: geçerli sıradaki geçiş başarıyla kalıcı kılınır (P2-B)", async () => {
    if (!dbAvailable) return skipMessage("GovernanceService.advanceRfcStage");
    const rfcEntity = await wiring.services.governanceService.proposeRfc({ proposedBy: UserId(randomUUID()) }, "governance_board");
    createdRfcIds.push(rfcEntity.id);

    const result = await wiring.services.governanceService.advanceRfcStage(rfcEntity.id, "review", "governance_board");
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value.stage).toBe("review");
  });

  it("advanceRfcStage: sıra dışı geçiş (draft->release) reddedilir, DB'ye dokunmaz", async () => {
    if (!dbAvailable) return skipMessage("GovernanceService.advanceRfcStage invalid order");
    const rfcEntity = await wiring.services.governanceService.proposeRfc({ proposedBy: UserId(randomUUID()) }, "governance_board");
    createdRfcIds.push(rfcEntity.id);

    const result = await wiring.services.governanceService.advanceRfcStage(rfcEntity.id, "release", "governance_board");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.reason).toBe("invalid_stage_transition");
  });

  it("grantException/grantOverride: overridable kural için başarılı, non-overridable için reddedilir/throw eder (P2-B)", async () => {
    if (!dbAvailable) return skipMessage("GovernanceService.grantException/grantOverride");
    const overridableId = `VAL-9${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`;
    const nonOverridableId = `VAL-9${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`;
    createdValIds.push(overridableId, nonOverridableId);
    await db.insert(validationRule).values([
      { valId: overridableId, sourceCode: "TEST-FIXTURE", level: "L9_GOVERNANCE", category: "informational", overridable: true },
      { valId: nonOverridableId, sourceCode: "TEST-FIXTURE", level: "L9_GOVERNANCE", category: "informational", overridable: false },
    ]);

    const exceptionResult = await wiring.services.governanceService.grantException(
      { rule: overridableId, scope: "block:*", reason: "r", approverId: UserId(randomUUID()), reviewDate: new Date() },
      "governance_board",
    );
    expect(isOk(exceptionResult)).toBe(true);

    const rejectedException = await wiring.services.governanceService.grantException(
      { rule: nonOverridableId, scope: "block:*", reason: "r", approverId: UserId(randomUUID()), reviewDate: new Date() },
      "governance_board",
    );
    expect(isErr(rejectedException)).toBe(true);
    if (isErr(rejectedException)) expect(rejectedException.error.reason).toBe("non_overridable_rule");

    const overrideEntity = await wiring.services.governanceService.grantOverride(
      { rule: overridableId, scope: "block:*", reason: "r", approverId: UserId(randomUUID()), reviewDate: new Date() },
      "governance_board",
    );
    expect(overrideEntity.rule).toBe(overridableId);

    await expect(
      wiring.services.governanceService.grantOverride(
        { rule: nonOverridableId, scope: "block:*", reason: "r", approverId: UserId(randomUUID()), reviewDate: new Date() },
        "governance_board",
      ),
    ).rejects.toThrow(/non-overridable/);
  });

  it("transferOwnership: KASITLI OLARAK hâlâ IMPLEMENTATION BLOCKED (P2-B — entityRef routing + haleftiyet uyumsuzluğu)", async () => {
    await expect(
      wiring.services.governanceService.transferOwnership("block:x", UserId(randomUUID()), UserId(randomUUID()), "governance_board"),
    ).rejects.toThrow(/IMPLEMENTATION BLOCKED/);
  });

  it("recordAuditLog: rule_ref FK ile ilişkilendirilir", async () => {
    if (!dbAvailable) return skipMessage("GovernanceService.recordAuditLog");
    // P2-B — `sourceCode` KASITLI OLARAK "TEST-FIXTURE" (canonical bir
    // sourceCode DEĞİL, ör. "S-01" değil): `validation-registry.seed.
    // integration.test.ts`nin "non-overridable küme DB'de de false" testi
    // canonical sourceCode'ları SAYAR — bu fixture paralel çalışırken
    // canonical bir sourceCode'u taklit ederse o testte flaky bir sayım
    // hatası üretirdi (ampirik olarak keşfedildi, P2-B).
    const valId = `VAL-9${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`;
    createdValIds.push(valId);
    await db
      .insert(validationRule)
      .values({ valId, sourceCode: "TEST-FIXTURE", level: "L1_SYNTAX", category: "mandatory", overridable: false });

    const entry = await wiring.services.governanceService.recordAuditLog({
      ruleRef: valId,
      actorId: UserId(randomUUID()),
      action: "test-action",
    });
    createdAuditLogIds.push(entry.id);
    expect(entry.ruleRef).toBe(valId);
  });

  it("determineReleaseType: boş fan-out -> independent, aksi halde coordinated", () => {
    expect(wiring.services.governanceService.determineReleaseType([])).toBe("independent");
    expect(wiring.services.governanceService.determineReleaseType(["block:x"])).toBe("coordinated");
  });
});
