import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, blockVersion, reviewRecord, validationResult } from "@/db/schema";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { createBlockCore, createBlockVersionCore } from "../blocks.core";
import {
  assertReviewEntryCore,
  assertReviewExitCore,
  openSourceDefectEscalationCore,
  submitReviewOutcomeCore,
} from "../review.core";

describe("actions/knowledge-engine/review (Architecture §7 'review.*')", () => {
  let dbAvailable = false;
  const createdBlockIds: string[] = [];
  /**
   * P2-M.1 — `submitOutcome` artık `assertExit`e bağımlı DEĞİL (bkz.
   * `review.service.ts` doc'u — döngüsellik kaldırıldı): dört-göz GEÇEN
   * senaryo (Outcome A) artık GERÇEKTEN BAŞARILI olur ve GERÇEK bir
   * `review_record` satırı yazar (`validation_result` YAN ETKİSİ artık
   * YOKTUR — `submitOutcome` bir daha `runForPhase`i hiç ÇAĞIRMAZ).
   */
  const createdReviewRecordIds: string[] = [];
  /** `assertReviewExitCore` (bkz. aşağıdaki Outcome A testi) `runForPhase`i çağırır — bu HÂLÂ bir `validation_result` satırı persist eder. */
  const createdValidationResultEntityRefs: string[] = [];

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (createdValidationResultEntityRefs.length > 0) {
      await db.delete(validationResult).where(inArray(validationResult.entityRef, createdValidationResultEntityRefs));
      createdValidationResultEntityRefs.length = 0;
    }
    if (createdReviewRecordIds.length > 0) {
      await db.delete(reviewRecord).where(inArray(reviewRecord.id, createdReviewRecordIds));
      createdReviewRecordIds.length = 0;
    }
    if (createdBlockIds.length > 0) {
      // block_version -> block restrict FK (Full Red Team Finding 7) — child önce.
      await db.delete(blockVersion).where(inArray(blockVersion.blockId, createdBlockIds));
      await db.delete(block).where(inArray(block.id, createdBlockIds));
      createdBlockIds.length = 0;
    }
  });

  /** Gerçek block + block_version (version "1.0.0") — P2-D dört-göz testleri için ortak fixture. */
  async function seedBlockVersion(createdBy: string): Promise<string> {
    const created = await createBlockCore({
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "draft",
      scope: "tr-9",
      supportsRef: null,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actingAs: "author",
    });
    if (!created.ok) throw new Error("beklenmeyen ret");
    createdBlockIds.push(created.value.id);
    await createBlockVersionCore({ blockId: created.value.id, version: "1.0.0", body: { text: "test" }, createdBy, actingAs: "author" });
    return created.value.id;
  }

  it("Zod: geçersiz outcome reddedilir", async () => {
    await expect(
      submitReviewOutcomeCore({
        contentRef: "block:x",
        contentVersion: "1.0.0",
        reviewerId: randomUUID(),
        outcome: "invalid" as never,
        violatedCodes: [],
        ruleVersions: "validation-rules-1.1.1",
        actingAs: "reviewer",
      }),
    ).rejects.toThrow();
  });

  it("assertEntry: bilinmeyen block için EN-3 dahil fail-closed (Sprint 3 alt-sistemleri yok)", async () => {
    const dbAvailable = await keDbAvailable();
    if (!dbAvailable) return skipMessage("review action — DB yok");
    const result = await assertReviewEntryCore({ contentRef: `block:${randomUUID()}` });
    expect(result.passed).toBe(false);
    expect(result.failedCriteria).toContain("EN-3");
  });

  it("assertExit: her zaman fail-closed (Sprint 3 — Validation Engine/DoD/AI alt-sistemleri kablolı değil)", async () => {
    const result = await assertReviewExitCore({ contentRef: "block:x" });
    expect(result.passed).toBe(false);
    expect(result.failedCriteria).toHaveLength(7);
  });

  it("submitOutcome: var olmayan block/sürüm için dört-göz İSPATLANAMAZ — author_unknown", async () => {
    const result = await submitReviewOutcomeCore({
      contentRef: "block:x",
      contentVersion: "1.0.0",
      reviewerId: randomUUID(),
      outcome: "approve",
      violatedCodes: [],
      ruleVersions: "validation-rules-1.1.1",
      actingAs: "reviewer",
    });
    expect(result).toEqual({ ok: false, error: { reason: "author_unknown" } });
  });

  /**
   * P2-M.1 — GERÇEK production path (Outcome A): dört-göz GEÇER VE
   * `submitOutcome` artık GERÇEKTEN BAŞARILI olur — genel yayın uygunluğu
   * (EX-2..EX-6, hâlâ bu sprintte fail-closed) ARTIK bu sonuca
   * KARIŞTIRILMAZ (bkz. `review.service.ts` doc'u). Bu, P2-M.1'in temel
   * kabul kriteridir: insan reviewer kararı artık üretim yolunda GERÇEKTEN
   * kalıcı kılınabilir.
   */
  it("submitOutcome dört-göz (gerçek DB): farklı yazar/reviewer → dört-göz GEÇER, karar GERÇEKTEN kaydedilir (Outcome A, P2-M.1)", async () => {
    if (!dbAvailable) return skipMessage("review action — DB yok");
    const authorId = randomUUID();
    const reviewerId = randomUUID();
    const blockId = await seedBlockVersion(authorId);
    const contentRef = `block:${blockId}`;

    const result = await submitReviewOutcomeCore({
      contentRef,
      contentVersion: "1.0.0",
      reviewerId,
      outcome: "approve",
      violatedCodes: [],
      ruleVersions: "validation-rules-1.1.1",
      actingAs: "reviewer",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      createdReviewRecordIds.push(result.value.id);
      expect(result.value).toMatchObject({ contentRef, contentVersion: "1.0.0", reviewerId, outcome: "approve" });
    }

    const persisted = await db.select({ id: reviewRecord.id }).from(reviewRecord).where(inArray(reviewRecord.contentRef, [contentRef]));
    expect(persisted).toHaveLength(1);

    // Genel yayın uygunluğu (assertExit) BAĞIMSIZ olarak hâlâ fail-closed
    // kalır — bu görev O davranışı DEĞİŞTİRMEDİ, yalnızca `submitOutcome`in
    // ona bağımlılığını KALDIRDI. `assertExit` kendi `runForPhase`i
    // ÇAĞIRIR — bu da bir `validation_result` satırı persist eder.
    createdValidationResultEntityRefs.push(contentRef);
    const exitGate = await assertReviewExitCore({ contentRef });
    expect(exitGate.passed).toBe(false);
  });

  it("submitOutcome dört-göz (P2-D, gerçek DB): reviewer == sürümün yazarı → REJECT (Outcome B)", async () => {
    if (!dbAvailable) return skipMessage("review action — DB yok");
    const authorId = randomUUID();
    const blockId = await seedBlockVersion(authorId);

    const result = await submitReviewOutcomeCore({
      contentRef: `block:${blockId}`,
      contentVersion: "1.0.0",
      reviewerId: authorId,
      outcome: "approve",
      violatedCodes: [],
      ruleVersions: "validation-rules-1.1.1",
      actingAs: "reviewer",
    });
    expect(result).toEqual({ ok: false, error: { reason: "reviewer_is_author" } });
  });

  it("submitOutcome dört-göz (P2-D, gerçek DB): tarihi NULL yazar (migration-öncesi satır simülasyonu) → FAIL CLOSED, author_unknown (Outcome C)", async () => {
    if (!dbAvailable) return skipMessage("review action — DB yok");
    const created = await createBlockCore({
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "draft",
      scope: "tr-9",
      supportsRef: null,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actingAs: "author",
    });
    if (!created.ok) throw new Error("beklenmeyen ret");
    createdBlockIds.push(created.value.id);
    // Tarihi (migration 0035 öncesi) satırı DOĞRUDAN simüle eder — `created_by`
    // sütunu NULL bırakılır. `createBlockVersionCore` HER ZAMAN gerçek bir
    // sunucu-türetilmiş kimlik talep ettiğinden (P2-D authority sınırı), bu
    // senaryo yalnızca doğrudan repository/DB seviyesinde üretilebilir —
    // "tarihi bilinmeyen yazar" durumunu taklit eden bilinçli bir istisna
    // (repository insertion doğrudan test edilmiyor; NULL author durumunu
    // GERÇEKÇİ şekilde üretmenin TEK yolu bu).
    await db.insert(blockVersion).values({ blockId: created.value.id, version: "1.0.0", body: { text: "legacy" }, createdBy: null });

    const result = await submitReviewOutcomeCore({
      contentRef: `block:${created.value.id}`,
      contentVersion: "1.0.0",
      reviewerId: randomUUID(),
      outcome: "approve",
      violatedCodes: [],
      ruleVersions: "validation-rules-1.1.1",
      actingAs: "reviewer",
    });
    expect(result).toEqual({ ok: false, error: { reason: "author_unknown" } });
  });

  it("openSourceDefectEscalation: yalnızca log — kalıcı kayıt YOK (Sprint 3 sınırı, gizlenmez)", async () => {
    await expect(
      openSourceDefectEscalationCore({
        contentRef: "fact_node:x",
        reason: "kaynak yanlış",
        escalatedTo: "unit_owner",
        actingAs: "reviewer",
      }),
    ).resolves.toBeUndefined();
  });
});
