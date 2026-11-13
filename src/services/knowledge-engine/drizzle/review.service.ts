import { randomUUID } from "node:crypto";
import { BlockId, ReviewRecordId } from "@/domain/knowledge-engine/shared/ids";
import type { ReviewOutcome } from "@/domain/knowledge-engine/shared/enums";
import type { ReviewRecord, SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import type { ValidationPhase, ValidationRegistry } from "@/domain/knowledge-engine/validation/types";
import type { ValidationRunResult } from "@/domain/knowledge-engine/shared/validation-report";
import {
  EXIT_CRITERIA,
  type ApproveFactNodeVersionInput,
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
import type { KeAuthoringOpRecorder, KeAuthoringOpSpec } from "@/application/ke-authoring-facts";
import { parseEntityRef } from "./entity-ref";
import { DrizzleValidationService } from "./validation.service";

/**
 * W5-D2 — the fact producer is loaded LAZILY, only on the PostgreSQL path (see {@link DrizzleReviewService}): this
 * module must stay importable without the database client, because the W5-B differential corpus generator drives this
 * class over in-memory fakes in plain Node (`npx tsx …/generate-ke-differential-corpus.mjs`, where `server-only`
 * throws) and inside vitest.
 */
const loadKeAuthoringFacts = () => import("@/application/ke-authoring-facts");

/** The recorder of a run over in-memory doubles: nothing reaches PostgreSQL, so nothing is recorded. */
const NO_FACT_RECORDER: KeAuthoringOpRecorder = Object.freeze({
  touch: () => {},
  touchWhere: async () => {},
  touchWrittenInTx: () => {},
  carryValidationResults: () => {},
  recordValidationResultWrites: async (_entityRef: string, write: () => Promise<void>) => write(),
  prior: () => {},
  note: () => {},
  publish: () => {},
});

/** Review §9 EX-7 / Content Spec §15.3 — içerik-tutarlılık ailesi, birebir M-03..M-07. */
const CONTENT_CONSISTENCY_SOURCE_CODES = new Set(["M-03", "M-04", "M-05", "M-06", "M-07"]);
/** M-03..M-06 → L3_SEMANTIC, M-07 → L4_REFERENCE (registry-data.ts) — bu iki seviyeden biri kısa-devre ile bloklanmışsa EX-7 doğrulanamaz. */
const CONTENT_CONSISTENCY_LEVELS = new Set(["L3_SEMANTIC", "L4_REFERENCE"]);

/**
 * P2-H.4 — Review §9 EX-4 / Editorial_Guidelines.md §12 — birebir
 * `EG · ED-1`..`EG · ED-10` (`eg-rules.ts`, hepsi `registry-data.ts`de
 * `L7_EDITORIAL` + `mandatory`). EX-7'nin `CONTENT_CONSISTENCY_*` deseniyle
 * AYNI mantık: bu on kural zaten `runForPhase`in TEK çağrısında çalışır,
 * yalnızca `assertExit` onları AYRI bir isimle YÜZEYE ÇIKARMIYORDU.
 */
const EDITORIAL_DOD_SOURCE_CODES = new Set([
  "EG · ED-1",
  "EG · ED-2",
  "EG · ED-3",
  "EG · ED-4",
  "EG · ED-5",
  "EG · ED-6",
  "EG · ED-7",
  "EG · ED-8",
  "EG · ED-9",
  "EG · ED-10",
]);
/** ED-1..10'un TAMAMI `L7_EDITORIAL`dedir (registry-data.ts) — bu seviye kısa-devre ile bloklanmışsa EX-4 doğrulanamaz. */
const EDITORIAL_DOD_LEVEL = "L7_EDITORIAL";

/**
 * `DrizzleReviewService` — `ReviewService`in (Sprint 0, frozen) gerçeklemesi.
 *
 * Entry/Exit kriterlerinin çoğu (EN-1/2/5/6/7, EX-2/3/5/6) AI Pipeline'ın
 * (transformer blocked, Sprint 6) veya hiç var olmayan DoD/Acceptance-
 * Criteria/human-approval-record alt sistemlerinin varlığını gerektirir —
 * bu servis o kriterleri UYDURMAZ, **fail-closed** (doğrulanamayan = geçmedi
 * sayılır) işaretler.
 *
 * EX-1 (üç katmanlı validation PASS), EX-7 (M-03..M-07 içerik-tutarlılığı)
 * ve EX-4 (Editoryal DoD, ED-1..10 — P2-H.4) ise ARTIK gerçekten
 * doğrulanabilir — Sprint 4/6 Validation Engine'i inşa etti. Bu sınıf onu
 * enjekte edilen `ValidationService`/`ValidationRegistry` üzerinden
 * GERÇEKTEN çağırır (Full Red Team Finding 1: önceki kod bunu hiç
 * denemiyor, bayat bir "motor yok" yorumuyla sabit false dönüyordu — motor
 * artık var). Eski `persist()` blocker'ı migration 0012 ile çözüldü;
 * `runForPhase` artık gerçek sonuç dönebilir ve EX-1/EX-7/EX-4 AYNI o
 * sonuçtan hesaplanır (EX-4, `EG · ED-1`..`ED-10`nin — hepsi zaten
 * `L7_EDITORIAL`de mandatory — EX-7'nin `CONTENT_CONSISTENCY_*` deseniyle
 * BİREBİR aynı biçimde sürümüdür; `ED-10`nin kalıcı olarak `false` dönmesi
 * — insan editoryal reviewer onay kaydı yok — EX-4'ün de bugün pratikte
 * HER ZAMAN başarısız kalmasını garanti eder, ama artık GERÇEK kanıttan,
 * sabit bir tohum değerinden değil). `DrizzleValidationService.loadSnapshot`
 * GERÇEK, tip-özel snapshot'lar toplar (Full Red Team / Final Audit
 * Finding 2, ayrıca P2-G'de `learning_objective` koluyla tamamlandı) —
 * snapshot-bağımlı kurallar artık YAPISAL geçmez, gerçekten değerlendirilir.
 * Genel kapı sonucu yine de EX-2/3/5/6 fail-closed kaldığı için bugün
 * DEĞİŞMEZ — içerik hiçbir koşulda yalnızca EX-1/EX-4/EX-7 ile
 * onaylanamaz. EX-3 (Content Spec §16.2 D-1..8) İSE, D-2/D-1/D-3'ün zaten
 * BAĞIMSIZ birer exit kriteri olarak (EX-1/EX-2/EX-5) izlenmesi, D-5'in
 * ayrı bir (bu içerik-bazlı kapıyla korelasyon KURULAMAYAN)
 * `content_health_metric` mekanizmasına ait olması ve D-3/D-8'in bu
 * kapının KENDİSİNİN sonucuna dairken bu kapıdan ÖNCE denetlenmelerinin
 * anlamsız olması (döngüsel) nedeniyle GERÇEKTEN yeni/katkı sağlayan bir
 * denetim SUNMAZ — EX-4'ün aksine kasıtlı olarak sabit fail-closed KALIR
 * (bkz. P2-H.4 denetimi).
 *
 * P2-M.1 — Yukarıdaki paragraf `assertExit`in KENDİSİ için hâlâ doğrudur
 * (genel yayın-uygunluğu kapısı bugün hâlâ EX-2/3/5/6 nedeniyle fail-closed
 * kalır — bu görev O davranışı DEĞİŞTİRMEDİ, DEĞİŞTİRMEMESİ de gerekmiyordu,
 * bkz. Section 15 "EX-2/3/5/6 kalabilir"). Değişen, YALNIZCA `submitOutcome`in
 * bu kapı sonucunu KENDİ başarısına KARIŞTIRMASIYDI: `assertExit`in EX-4/
 * ED-10 kontrolü TAM OLARAK `submitOutcome`in KENDİ `append`inin üreteceği
 * kanıtı ARADIĞINDAN, `append`den ÖNCE `assertExit`e bağımlı olmak gerçek
 * bir DÖNGÜSELLİKTİ (kayıt hiç yokken exit hep başarısız, bu yüzden kayıt
 * hiç yazılamıyordu). Çözüm `submitOutcome`in doc'unda ayrıntılı: insan
 * kararı (dört-göz sonrası) KOŞULSUZ kaydedilir; genel yayın uygunluğu
 * ayrı, HALEN var olan `assertExit` çağrısıyla SORULUR.
 *
 * P2-N — İKİ değişiklik: (1) EX-5 artık ED-10 (EX-4) ile AYNI gerçek
 * `review_record` kanıtından hesaplanır — kalıcı sabit `false` DEĞİL
 * (P2-M.2 audit: Content Spec §17.3'ün EX-5'i ile Editorial §12'nin ED-10'u
 * FARKLI kaynak belgelerdir ama AYNI onay olayıyla karşılanır — iki ayrı
 * onay İCAT EDİLMEDİ). (2) `assertExitForVersion` eklendi — `assertExit`in
 * mevcut-durum/pointer-tabanlı hedeflemesi (P2-M.2 audit'te kanıtlanan
 * "Blocker A") KORUNDU, DEĞİŞTİRİLMEDİ; sürüm-hedefli değerlendirme AYRI,
 * yeni bir metotla sunulur (P2-L'nin `runForVersion` ile AYNI "ayrı, adı
 * farklı metot" gerekçesi). Genel yayın uygunluğu HÂLÂ EX-2/3/6 nedeniyle
 * fail-closed kalır (Governance §17/§18: bu üç kritere karşılık gelen
 * Acceptance Criteria/DoD/AI-traceability alt sistemleri bu sprintte hiç
 * yok) — Release Manager + Board onayı gerektiren gerçek YAYIN yetkisi
 * (Governance §17.1) bu görevin KAPSAMI DIŞINDADIR; bu sınıf yalnızca
 * DEĞERLENDİRME yapar, hiçbir yayın/onay eylemi GERÇEKLEŞTİRMEZ.
 *
 * W5-D2 (WAVE5_EXECUTION_BRIEF §4 "W5-D2") — FACT EMISSION. Three methods are authoring ops, each run through
 * `runKeAuthoringOp` (one transaction, the fact inserted last):
 *   - `submitOutcome`          → `review.submit_outcome` (the `review_record` it appends; a four-eyes rejection wrote
 *                                nothing and emits no fact);
 *   - `approveFactNodeVersion` → `fact_node.approve_version` (normally nested inside `FactNodeService.approveVersion`'s
 *                                op of the same name, which it then joins);
 *   - `assertExit`             → `review.assert_exit` (the fresh `validation_result` row of its nested `validation.run`,
 *                                carried as `validationResults`; when the run threw nothing was written: no fact).
 * `assertExitForVersion` is NOT an op of its own: its only write is `ValidationService.runForVersion` (`validation.run`),
 * which joins the caller's op (`block.promote_update_version`) or is its own root op.
 * Every best-effort (error-swallowing) step — the four-eyes author lookup, the validation run, the approval-record reads —
 * runs in `withKeAuthoringSavepoint` (D1 open note): a swallowed SQL error rolls back only that savepoint, so the op
 * returns its typed result (e.g. a `not_eligible` promotion) instead of failing closed with 25P02 at its next statement.
 * `openSourceDefectEscalation` writes nothing (log only) and is not an op; `assertEntry`, `hasApprovedVersion` and
 * `outcomeToNextStatus` only read.
 *
 * PERSISTENCE CHECK — facts and savepoints exist only on the PostgreSQL stack, i.e. when this service is wired to the
 * `DrizzleValidationService` (production `src/actions/knowledge-engine/wiring.ts` and the integration test wiring). Over
 * in-memory doubles (the W5-B differential corpus, brief T5) there is no transaction to record in: the methods run
 * exactly as before W5-D2, with a no-op recorder, and never load the database client.
 */
export class DrizzleReviewService implements ReviewService {
  constructor(
    private readonly reviewRepo: ReviewRepository,
    private readonly blockRepo: BlockRepository,
    private readonly validationService: ValidationService,
    private readonly validationRegistry: ValidationRegistry,
    private readonly logger: Logger,
  ) {}

  /** W5-D2 — true on the PostgreSQL stack (see the class doc, "PERSISTENCE CHECK"). */
  private get recordsFacts(): boolean {
    return this.validationService instanceof DrizzleValidationService;
  }

  /** W5-D2 — runs `body` as the authoring op `spec` on the PostgreSQL stack; over in-memory doubles, directly. */
  private async authoringOp<T>(spec: KeAuthoringOpSpec, body: (fact: KeAuthoringOpRecorder) => Promise<T>): Promise<T> {
    if (!this.recordsFacts) return body(NO_FACT_RECORDER);
    const { runKeAuthoringOp } = await loadKeAuthoringFacts();
    return runKeAuthoringOp(spec, body);
  }

  /** W5-D2 — a best-effort step whose error the caller swallows: in a savepoint on the PostgreSQL stack. */
  private async bestEffort<T>(step: () => Promise<T>): Promise<T> {
    if (!this.recordsFacts) return step();
    const { withKeAuthoringSavepoint } = await loadKeAuthoringFacts();
    return withKeAuthoringSavepoint(step);
  }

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
   * P2-N — `assertExit`/`assertExitForVersion`in PAYLAŞTIĞI, EX-1/EX-4/EX-7'yi
   * BİR `ValidationRunResult`tan hesaplayan saf yardımcı. `assertExit`in
   * ÖNCEKİ (P2-H.4) mantığıyla BİREBİR aynıdır — yalnızca iki çağıran
   * arasında TEKRARLANMAMASI için çıkarılmıştır, davranış değişmedi.
   */
  private validationDerivedFailures(result: ValidationRunResult): ReadonlySet<ExitCriterionCode> {
    const failed = new Set<ExitCriterionCode>();

    const hasMandatoryViolation = result.violations.some((v) => v.category === "mandatory");
    if (hasMandatoryViolation || result.notEvaluated.length > 0) {
      failed.add("EX-1");
    }

    const hasContentConsistencyViolation = result.violations.some((v) => {
      const descriptor = this.validationRegistry.resolve(v.code);
      return descriptor !== undefined && CONTENT_CONSISTENCY_SOURCE_CODES.has(descriptor.sourceCode);
    });
    const hasBlockedContentConsistencyLevel = result.notEvaluated.some((n) => CONTENT_CONSISTENCY_LEVELS.has(n.level));
    if (hasContentConsistencyViolation || hasBlockedContentConsistencyLevel) {
      failed.add("EX-7");
    }

    const hasEditorialDodViolation = result.violations.some((v) => {
      const descriptor = this.validationRegistry.resolve(v.code);
      return descriptor !== undefined && EDITORIAL_DOD_SOURCE_CODES.has(descriptor.sourceCode);
    });
    const isEditorialDodBlocked = result.notEvaluated.some((n) => n.level === EDITORIAL_DOD_LEVEL);
    if (hasEditorialDodViolation || isEditorialDodBlocked) {
      failed.add("EX-4");
    }

    return failed;
  }

  /**
   * P2-N — EX-5 ("Bağımsız insan reviewer onayı alındı", Content Spec
   * §17.3) için ED-10 (EX-4) ile AYNI kanıt kaynağını (`review_record`, TAM
   * `contentRef`+`contentVersion` eşleşmesi, `outcome="approve"`) okur
   * (P2-M.2 audit: kaynakları farklı — Content Spec §17.3 vs Editorial
   * §12 — ama TEK bir onay olayı HER İKİSİNİ de karşılar; iki AYRI onay
   * İCAT EDİLMEZ). Herhangi bir hata (geçersiz ref, DB) fail-closed'a
   * (`false`) düşer, asla çağırana SIZMAZ.
   */
  private async hasApprovalRecord(contentRef: string, version: SemanticVersion): Promise<boolean> {
    const records = await this.reviewRepo.listForContent(contentRef);
    return records.some((r) => r.contentVersion === version && r.outcome === "approve");
  }

  /** `assertExit`in mevcut-durum EX-5'i: `assertExit`in KENDİSİNİN her zaman hedeflediği aynı `block.latest_published_version`. Yalnızca Block için anlamlıdır. */
  private async hasCurrentStateApproval(contentRef: string): Promise<boolean> {
    try {
      // W5-D2: best-effort reads — a SQL error rolls back only this savepoint (see the class doc).
      return await this.bestEffort(async () => {
        const parsed = parseEntityRef(contentRef);
        if (parsed.table !== "block") return false;
        const block = await this.blockRepo.findById(BlockId(parsed.id));
        if (block === null || block.latestPublishedVersion === null) return false;
        return await this.hasApprovalRecord(contentRef, block.latestPublishedVersion);
      });
    } catch {
      return false;
    }
  }

  /**
   * EX-2/3/6: Acceptance Criteria/DoD/AI traceability teyit KAYDI —
   * hiçbirinin bu sprintte bir alt sistemi/veri kaynağı yok; fail-closed
   * kalır (EX-3'ün P2-H.4 denetimi: Content Spec §16.2'nin D-1..8 maddeleri
   * ya zaten AYRI izlenen exit kriterlerine — EX-1/EX-2/EX-5 — indirgeniyor,
   * ya ayrı, bu kapıyla korele edilemeyen bir mekanizmaya —
   * `content_health_metric` — ait, ya da bu kapının KENDİSİNİN SONUCUNA
   * dair olduğundan döngüsel; hiçbiri gerçekten YENİ bir denetim sunmuyor).
   *
   * EX-1/EX-4/EX-7: gerçek `ValidationService.runForPhase("review")`
   * ÇAĞRILIR. Sonuç üretilirse Mandatory ihlal/kısa-devre YOKSA geçilmiş
   * sayılır; çağrı throw ederse (ör. IMPLEMENTATION BLOCKED — gerçek
   * editoryal metin/AI içeriği veya `persist()`in Sprint 2 boşluğu)
   * doğrulanamadığı için fail-closed kalır — asla sessizce PASS SAYILMAZ.
   *
   * P2-N — EX-5 ARTIK gerçek `review_record` kanıtından hesaplanır (bkz.
   * `hasCurrentStateApproval` doc'u) — kalıcı sabit `false` DEĞİL. Bu,
   * `assertExit`in HEDEFLEME davranışını (mevcut-durum/pointer-tabanlı)
   * DEĞİŞTİRMEZ — yalnızca EX-5'in ED-10 (P2-M) ile AYNI şekilde artık
   * GERÇEK kanıttan hesaplandığı anlamına gelir.
   */
  async assertExit(contentRef: string): Promise<ExitGateResult> {
    // W5-D2: `review.assert_exit` — the nested `validation.run` declares its `validation_result` row (effect +
    // `validationResults`); when the run threw, nothing was written and the op emits no fact. The frozen signature
    // carries no caller identity: the actor comes from `withKeActor` (Server Action) or is `unresolved`.
    return this.authoringOp({ op: "review.assert_exit", input: { contentRef }, actor: {} }, () => this.assertExitInOp(contentRef));
  }

  private async assertExitInOp(contentRef: string): Promise<ExitGateResult> {
    const failedCriteria = new Set<ExitCriterionCode>(["EX-2", "EX-3", "EX-6"]);

    try {
      const result = await this.bestEffort(() => this.validationService.runForPhase(contentRef, "review"));
      for (const code of this.validationDerivedFailures(result)) failedCriteria.add(code);
    } catch (error) {
      this.logger.warn("exit gate: validation sonucu üretilemedi (IMPLEMENTATION BLOCKED olabilir) — EX-1/EX-4/EX-7 doğrulanamadı", {
        contentRef,
        error: error instanceof Error ? error.message : String(error),
      });
      failedCriteria.add("EX-1");
      failedCriteria.add("EX-4");
      failedCriteria.add("EX-7");
    }

    if (!(await this.hasCurrentStateApproval(contentRef))) {
      failedCriteria.add("EX-5");
    }

    const orderedFailures = EXIT_CRITERIA.map((c) => c.code).filter((code) => failedCriteria.has(code));
    return { passed: orderedFailures.length === 0, failedCriteria: orderedFailures };
  }

  /**
   * P2-N — bkz. arayüz doc'u (`ReviewService.assertExitForVersion`).
   * `assertExit`in AYNI EX-1/EX-4/EX-7/EX-2/3/6 mantığını kullanır — TEK
   * fark: `ValidationService.runForVersion(contentRef, contentVersion,
   * phase)` çağrılır (TAM talep edilen sürümü hedefler, pointer'a HİÇ
   * bakmaz — P2-L) ve EX-5 kanıtı `contentVersion`e TAM eşleşen
   * `review_record`den okunur (pointer'ın işaret ettiği sürüme DEĞİL).
   */
  async assertExitForVersion(contentRef: string, contentVersion: SemanticVersion, phase: ValidationPhase): Promise<ExitGateResult> {
    const failedCriteria = new Set<ExitCriterionCode>(["EX-2", "EX-3", "EX-6"]);

    // W5-D2: both best-effort steps run in savepoints (D1 open note) — inside `block.promote_update_version` a swallowed
    // SQL error no longer aborts the op's transaction; the promotion is then rejected `not_eligible` (typed).
    try {
      const result = await this.bestEffort(() => this.validationService.runForVersion(contentRef, contentVersion, phase));
      for (const code of this.validationDerivedFailures(result)) failedCriteria.add(code);
    } catch (error) {
      this.logger.warn(
        "sürüm-hedefli exit gate: validation sonucu üretilemedi (IMPLEMENTATION BLOCKED olabilir) — EX-1/EX-4/EX-7 doğrulanamadı",
        {
          contentRef,
          contentVersion,
          phase,
          error: error instanceof Error ? error.message : String(error),
        },
      );
      failedCriteria.add("EX-1");
      failedCriteria.add("EX-4");
      failedCriteria.add("EX-7");
    }

    let hasApproval: boolean;
    try {
      hasApproval = await this.bestEffort(() => this.hasApprovalRecord(contentRef, contentVersion));
    } catch {
      hasApproval = false;
    }
    if (!hasApproval) {
      failedCriteria.add("EX-5");
    }

    const orderedFailures = EXIT_CRITERIA.map((c) => c.code).filter((code) => failedCriteria.has(code));
    return { passed: orderedFailures.length === 0, failedCriteria: orderedFailures };
  }

  /**
   * P2-D — "reviewer_is_author" (dört-göz, Content Spec §17.3; Review §6.1)
   * artık GERÇEKTEN denetlenir: `block_version.created_by` (migration 0035)
   * bu SÜRÜMÜ oluşturan sunucu-türetilmiş kimliği taşır. `input.contentRef`
   * (`"<table>:<uuid>"`, bkz. `entity-ref.ts`) + `input.contentVersion`
   * birlikte İNCELENEN TAM SÜRÜMÜ tanımlar (`review_record`in kendi şema
   * yorumu: "content+version" polimorfik) — `blockRepo.findVersion` YALNIZCA
   * bu sürümü okur, ne bloğun güncel/latest sürümünü ne orijinal blok
   * yaratıcısını (`block.unit_owner_id` DEĞİL).
   *
   * Yazar bilinmiyorsa (tarihi `NULL` satır — migration ÖNCESİ, uydurulmadı),
   * içerik türü block DEĞİLSE (bu sistemde yalnızca Block'lar sürümlenir/
   * yazar taşır — `assertEntry`in aynı `table==="block"` ayrımıyla tutarlı),
   * VEYA arama sürecinin KENDİSİ başarısız olursa (geçersiz `contentRef`/
   * `contentVersion` biçimi, var olmayan sürüm, DB hatası — "Do not throw a
   * generic DB error to the client" ilkesi) dört-göz İSPATLANAMAZ —
   * fail-closed, ama `reviewer_is_author` (="aynı kişi") ile KARIŞTIRILMAZ,
   * ayrı `author_unknown` nedeniyle reddedilir; asla ham bir throw/DB
   * hatası çağırana SIZMAZ.
   *
   * P2-M.1 — Review Workflow §17.1'in KENDİ tablosu: "APPROVE | Tüm Exit
   * Criteria (§9) geçti". EX-5 ("Bağımsız insan reviewer onayı alındı") ve
   * EX-4'ün ED-10'u ("insan editoryal onayı"), TAM OLARAK bu metodun
   * ürettiği `review_record`in KENDİSİDİR — reviewer'ın kararı, önceden var
   * olan bir "sistem zaten geçti" olgusunu TEYİT ETMEZ; kararIN KENDİSİ o
   * kanıtı YARATIR. Önceki gerçekleme bunu TERSİNE çeviriyordu: `append`den
   * ÖNCE `assertExit`i çağırıyor ve `assertExit`in ED-10 kontrolü tam olarak
   * BU `append`in üreteceği kaydı ARADIĞINDAN — kayıt henüz yokken exit HER
   * ZAMAN başarısız oluyor, bu yüzden `append`e HİÇBİR ZAMAN ulaşılamıyordu
   * (P2-M.1 audit'inde kanıtlanan gerçek döngüsellik). Ayrıca bu davranış
   * REWORK/REJECT için de YANLIŞTI: bir reviewer TAM OLARAK kriterler
   * KARŞILANMADIĞI için reddediyor/rework istiyorsa, "exit gate geçmedi"
   * gerekçesiyle o kararın KENDİSİNİ reddetmek anlamsızdı (§9.1: "Exit
   * Criteria karşılanmıyorsa sonuç REWORK veya REJECT olur" — bu, REWORK/
   * REJECT'in NORMAL, BEKLENEN tetikleyicisidir, bir engel değil).
   *
   * Çözüm (R1 modeli): insan kararı ÖNCE, koşulsuz (yalnızca dört-göz
   * denetiminden sonra) kalıcı kılınır — HER ÜÇ outcome için de AYNI şekilde,
   * "yalnızca approve özel" bir istisna İCAT EDİLMEDİ (Section 10). Genel
   * yayın/tanıtım uygunluğu (TÜM Exit Criteria) ARTIK bu metodun sonucuna
   * KARIŞTIRILMAZ — bu, ZATEN ayrı, halka açık `assertExit`in (dolayısıyla
   * `assertReviewExit` Server Action'ının) işidir; çağıran bu kararDAN SONRA
   * onu AYRICA çağırabilir. Bu yüzden `InvalidReviewSubmission`dan
   * `"exit_gate_not_passed"` KALDIRILDI (artık HİÇBİR koşulda üretilmez) —
   * `submitOutcome`in sonucu ARTIK yalnızca TEK bir şeyi anlamlandırır:
   * "reviewer'ın kararı geçerli biçimde kaydedildi mi" — "içerik şu an
   * yayına hazır mı" sorusuyla bir daha KARIŞTIRILMAZ.
   */
  async submitOutcome(
    input: SubmitReviewOutcomeInput,
    actingAs: Role,
  ): Promise<Result<ReviewRecord, InvalidReviewSubmission>> {
    // W5-D2: `review.submit_outcome` — the four-eyes read and the `review_record` append in one transaction with the
    // fact (the record's id is service-generated, so it is declared by key). A rejection wrote nothing: no fact.
    return this.authoringOp(
      { op: "review.submit_outcome", input: { ...input }, actor: { userId: input.reviewerId, role: actingAs } },
      async (fact) => {
        const result = await this.submitOutcomeInOp(input, actingAs);
        if (result.ok) fact.touch("review_record", { id: result.value.id });
        return result;
      },
    );
  }

  private async submitOutcomeInOp(
    input: SubmitReviewOutcomeInput,
    actingAs: Role,
  ): Promise<Result<ReviewRecord, InvalidReviewSubmission>> {
    let authorId: string | null;
    try {
      // W5-D2: best-effort read (its error is swallowed into `author_unknown`) — in a savepoint, see the class doc.
      authorId = await this.bestEffort(async () => {
        const parsedRef = parseEntityRef(input.contentRef);
        const version =
          parsedRef.table === "block" ? await this.blockRepo.findVersion(BlockId(parsedRef.id), input.contentVersion) : null;
        return version?.createdBy ?? null;
      });
    } catch (error) {
      this.logger.warn("review outcome reddedildi: sürüm yazarı aranırken hata oluştu (dört-göz ispatlanamadı)", {
        contentRef: input.contentRef,
        contentVersion: input.contentVersion,
        actingAs,
        error: error instanceof Error ? error.message : String(error),
      });
      authorId = null;
    }

    if (authorId === null) {
      this.logger.warn("review outcome reddedildi: sürüm yazarı bilinmiyor (dört-göz ispatlanamadı)", {
        contentRef: input.contentRef,
        contentVersion: input.contentVersion,
        actingAs,
      });
      return err({ reason: "author_unknown" });
    }
    if (authorId === input.reviewerId) {
      this.logger.warn("review outcome reddedildi: reviewer, sürümün yazarıyla aynı (dört-göz, Content Spec §17.3)", {
        contentRef: input.contentRef,
        contentVersion: input.contentVersion,
        actingAs,
      });
      return err({ reason: "reviewer_is_author" });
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

  /**
   * P2-P — bkz. arayüz doc'u (`ApproveFactNodeVersionInput`). `submitOutcome`in
   * yazar-arama/dört-göz mantığı KASITLI olarak PAYLAŞILMAZ — FN-A modelinde
   * reddedilecek bir durum yok, karar KOŞULSUZ kaydedilir (P2-M.1'in "insan
   * kararı önce, koşulsuz" ilkesiyle AYNI). `violatedCodes`/`ruleVersions`
   * FactNode için anlamlı bir kural-çalıştırma sonucu TAŞIMAZ (bkz. P2-P
   * teslim raporu — FactNode yayını için ayrı bir validation fazı YOKTUR);
   * bu yüzden sabit, dürüst bir "n/a" değeri yazılır — uydurma bir kural
   * sürümü İCAT EDİLMEZ.
   */
  async approveFactNodeVersion(input: ApproveFactNodeVersionInput, actingAs: Role): Promise<ReviewRecord> {
    // W5-D2: `fact_node.approve_version` — normally nested in `FactNodeService.approveVersion`'s op of the same name
    // (joins it); called directly it is its own root op. The service-generated record id is declared by key.
    return this.authoringOp(
      { op: "fact_node.approve_version", input: { ...input }, actor: { userId: input.reviewerId, role: actingAs } },
      async (fact) => {
        const record = await this.approveFactNodeVersionInOp(input, actingAs);
        fact.touch("review_record", { id: record.id });
        return record;
      },
    );
  }

  private async approveFactNodeVersionInOp(input: ApproveFactNodeVersionInput, actingAs: Role): Promise<ReviewRecord> {
    const record: ReviewRecord = {
      id: ReviewRecordId(randomUUID()),
      contentRef: input.contentRef,
      contentVersion: input.contentVersion,
      reviewerId: input.reviewerId,
      outcome: "approve",
      violatedCodes: [],
      ruleVersions: "n/a",
      createdAt: new Date(),
    };
    await this.reviewRepo.append(record);
    this.logger.info("fact_node onayı kaydedildi", {
      contentRef: input.contentRef,
      contentVersion: input.contentVersion,
      actingAs,
    });
    return record;
  }

  /** P2-P — bkz. arayüz doc'u. `hasApprovedReviewRecord` (Block, private, P2-M) ile AYNI desen, genel amaçlı. */
  async hasApprovedVersion(contentRef: string, contentVersion: SemanticVersion): Promise<boolean> {
    const records = await this.reviewRepo.listForContent(contentRef);
    return records.some((r) => r.contentVersion === contentVersion && r.outcome === "approve");
  }
}
