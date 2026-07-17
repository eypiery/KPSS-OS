import { randomUUID } from "node:crypto";
import { BlockId, ReviewRecordId } from "@/domain/knowledge-engine/shared/ids";
import type { ReviewOutcome } from "@/domain/knowledge-engine/shared/enums";
import type { ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import type { ValidationRegistry } from "@/domain/knowledge-engine/validation/types";
import {
  EXIT_CRITERIA,
  type EntryCriterionCode,
  type EntryGateResult,
  type ExitCriterionCode,
  type ExitGateResult,
  type InvalidReviewSubmission,
  type ReviewService,
  type SourceDefectEscalation,
  type SubmitReviewOutcomeInput,
} from "../review.service";
import type { ValidationService } from "../validation.service";
import type { ReviewRepository } from "@/repositories/knowledge-engine/review.repository";
import type { BlockRepository } from "@/repositories/knowledge-engine/block.repository";
import type { Logger } from "@/lib/knowledge-engine/logger";
import { parseEntityRef } from "./entity-ref";

/** Review §9 EX-7 / Content Spec §15.3 — içerik-tutarlılık ailesi, birebir M-03..M-07. */
const CONTENT_CONSISTENCY_SOURCE_CODES = new Set(["M-03", "M-04", "M-05", "M-06", "M-07"]);
/** M-03..M-06 → L3_SEMANTIC, M-07 → L4_REFERENCE (registry-data.ts) — bu iki seviyeden biri kısa-devre ile bloklanmışsa EX-7 doğrulanamaz. */
const CONTENT_CONSISTENCY_LEVELS = new Set(["L3_SEMANTIC", "L4_REFERENCE"]);

/**
 * `DrizzleReviewService` — `ReviewService`in (Sprint 0, frozen) gerçeklemesi.
 *
 * Entry/Exit kriterlerinin çoğu (EN-1/2/5/6/7, EX-2..6) AI Pipeline'ın
 * (transformer blocked, Sprint 6) veya hiç var olmayan DoD/Acceptance-
 * Criteria/human-approval-record alt sistemlerinin varlığını gerektirir —
 * bu servis o kriterleri UYDURMAZ, **fail-closed** (doğrulanamayan = geçmedi
 * sayılır) işaretler.
 *
 * EX-1 (üç katmanlı validation PASS) ve EX-7 (M-03..M-07 içerik-tutarlılığı)
 * ise ARTIK gerçekten doğrulanabilir — Sprint 4/6 Validation Engine'i inşa
 * etti. Bu sınıf onu enjekte edilen `ValidationService`/`ValidationRegistry`
 * üzerinden GERÇEKTEN çağırır (Full Red Team Finding 1: önceki kod bunu hiç
 * denemiyor, bayat bir "motor yok" yorumuyla sabit false dönüyordu — motor
 * artık var). Eski `persist()` blocker'ı migration 0012 ile çözüldü;
 * `runForPhase` artık gerçek sonuç dönebilir ve EX-1/EX-7 o sonuçtan
 * hesaplanır. DİKKAT: `loadEntityData` ham entity verdiği için snapshot-
 * bağımlı kurallar şimdilik YAPISAL geçer (bkz. `DrizzleValidationService.
 * loadEntityData` notu — ayrı, açık bulgu); bu, genel kapı sonucunu bugün
 * DEĞİŞTİRMEZ çünkü EX-2..EX-6 fail-closed kalmaya devam eder — içerik
 * hiçbir koşulda yalnızca EX-1/EX-7 ile onaylanamaz.
 */
export class DrizzleReviewService implements ReviewService {
  constructor(
    private readonly reviewRepo: ReviewRepository,
    private readonly blockRepo: BlockRepository,
    private readonly validationService: ValidationService,
    private readonly validationRegistry: ValidationRegistry,
    private readonly logger: Logger,
  ) {}

  async assertEntry(contentRef: string): Promise<EntryGateResult> {
    // EN-1/2/5/6/7: Validation Engine, yazar öz-denetimi çıktısı, Duplicate
    // Prevention Check ve AI pre-validation bu sprintte YOK — doğrulanamaz.
    const failedCriteria = new Set<EntryCriterionCode>(["EN-1", "EN-2", "EN-5", "EN-6", "EN-7"]);

    const parsed = parseEntityRef(contentRef);
    if (parsed.table === "block") {
      const blockId = BlockId(parsed.id);
      const [learningObjectives, concepts] = await Promise.all([
        this.blockRepo.listLearningObjectives(blockId),
        this.blockRepo.listConcepts(blockId),
      ]);
      if (learningObjectives.length === 0 || concepts.length === 0) {
        failedCriteria.add("EN-3");
      }
      // EN-4: `block_fact_ref.fact_node_id` NOT NULL + FK — olgu Fact Node'a
      // bağlı olmadan satır zaten var olamaz; yapısal olarak her zaman geçer.
    } else {
      // Yalnızca `block` içeriği için LO/Concept bağı doğrulanabilir.
      failedCriteria.add("EN-3");
    }

    return { passed: failedCriteria.size === 0, failedCriteria: [...failedCriteria] };
  }

  /**
   * EX-2..EX-6: Acceptance Criteria/DoD/Editorial DoD/bağımsız insan
   * reviewer onay KAYDI/AI traceability teyit KAYDI — hiçbirinin bu
   * sprintte bir alt sistemi/veri kaynağı yok; fail-closed kalır.
   *
   * EX-1/EX-7: gerçek `ValidationService.runForPhase("review")` ÇAĞRILIR.
   * Sonuç üretilirse Mandatory ihlal/kısa-devre YOKSA geçilmiş sayılır;
   * çağrı throw ederse (ör. IMPLEMENTATION BLOCKED — gerçek editoryal
   * metin/AI içeriği veya `persist()`in Sprint 2 boşluğu) doğrulanamadığı
   * için fail-closed kalır — asla sessizce PASS SAYILMAZ.
   */
  async assertExit(contentRef: string): Promise<ExitGateResult> {
    const failedCriteria = new Set<ExitCriterionCode>(["EX-2", "EX-3", "EX-4", "EX-5", "EX-6"]);

    try {
      const result = await this.validationService.runForPhase(contentRef, "review");

      const hasMandatoryViolation = result.violations.some((v) => v.category === "mandatory");
      if (hasMandatoryViolation || result.notEvaluated.length > 0) {
        failedCriteria.add("EX-1");
      }

      const hasContentConsistencyViolation = result.violations.some((v) => {
        const descriptor = this.validationRegistry.resolve(v.code);
        return descriptor !== undefined && CONTENT_CONSISTENCY_SOURCE_CODES.has(descriptor.sourceCode);
      });
      const hasBlockedContentConsistencyLevel = result.notEvaluated.some((n) =>
        CONTENT_CONSISTENCY_LEVELS.has(n.level),
      );
      if (hasContentConsistencyViolation || hasBlockedContentConsistencyLevel) {
        failedCriteria.add("EX-7");
      }
    } catch (error) {
      this.logger.warn("exit gate: validation sonucu üretilemedi (IMPLEMENTATION BLOCKED olabilir) — EX-1/EX-7 doğrulanamadı", {
        contentRef,
        error: error instanceof Error ? error.message : String(error),
      });
      failedCriteria.add("EX-1");
      failedCriteria.add("EX-7");
    }

    const orderedFailures = EXIT_CRITERIA.map((c) => c.code).filter((code) => failedCriteria.has(code));
    return { passed: orderedFailures.length === 0, failedCriteria: orderedFailures };
  }

  /**
   * "reviewer_is_author" (dört-göz) denetimi IMPLEMENTATION BLOCKED'dır:
   * hiçbir Sprint 1 tablosu içeriğin YAZARINI (author — owner'dan farklı
   * bir RACI rolü) saklamaz; yalnızca `unit_owner_id`/`domain_owner_id`
   * vardır ve Content Spec bunları "yazar" ile eş tutmaz. Bu yüzden bu
   * denetim UYGULANMAZ (uydurma bir alan karşılaştırması yapılmaz);
   * yalnızca exit-gate denetlenir.
   */
  async submitOutcome(
    input: SubmitReviewOutcomeInput,
    actingAs: Role,
  ): Promise<Result<ReviewRecord, InvalidReviewSubmission>> {
    const exitGate = await this.assertExit(input.contentRef);
    if (!exitGate.passed) {
      this.logger.warn("review outcome reddedildi: exit gate geçmedi", { contentRef: input.contentRef, actingAs });
      return err({ reason: "exit_gate_not_passed" });
    }

    const record: ReviewRecord = { ...input, id: ReviewRecordId(randomUUID()), createdAt: new Date() };
    await this.reviewRepo.append(record);
    this.logger.info("review outcome kaydedildi", { contentRef: input.contentRef, outcome: input.outcome, actingAs });
    return ok(record);
  }

  /**
   * Not: frozen dönüş tipi yalnızca `"published" | "draft" | "rejected"`
   * içerir — Content Spec §17.1'in durum makinesindeki ARA `approved`
   * durumunu ayrı bir değer olarak temsil etmez. "approve" bu üç değerden
   * yalnızca "published" ile tutarlı olduğundan ona eşlenir; bu arayüzün
   * kendi (frozen) seçimidir, burada yeniden yorumlanmaz.
   */
  outcomeToNextStatus(outcome: ReviewOutcome): "published" | "draft" | "rejected" {
    switch (outcome) {
      case "approve":
        return "published";
      case "rework":
        return "draft";
      case "reject":
        return "rejected";
    }
  }

  /**
   * Review §21.2: review askıya alınır (durum değişmez), Fact/Concept
   * owner'a eskalasyon açılır. Hiçbir Sprint 1 tablosu escalation kaydı
   * taşımadığından (yeni tablo bu sprintte YASAK), kalıcılık yalnızca
   * logger üzerinden sağlanır — bu KALICI bir veritabanı kaydı DEĞİLDİR
   * (bkz. teslim raporu §7).
   */
  async openSourceDefectEscalation(input: SourceDefectEscalation, actingAs: Role): Promise<void> {
    this.logger.error("kaynak hatası eskalasyonu açıldı (yalnızca log — kalıcı tablo yok)", {
      contentRef: input.contentRef,
      reason: input.reason,
      escalatedTo: input.escalatedTo,
      actingAs,
    });
  }
}
