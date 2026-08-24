import type { ReviewOutcome } from "@/domain/knowledge-engine/shared/enums";
import type { ReviewRecord, SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { ValidationPhase } from "@/domain/knowledge-engine/validation/types";

/**
 * `ReviewService` — Technical Architecture §10.
 *
 * Review Workflow §8 (Entry) / §9 (Exit) — birebir transkripsiyon.
 * Review orkestre eder; kural üretmez, teknik doğruyu değiştirmez
 * (Review §RP-1, §RP-2). `M-03..M-07` deterministiktir ve Validation
 * gate içinde otomatik doğrulanır — reviewer bunları elle tekrar
 * kontrol ETMEZ (Review §15, RT-01; Architecture §10.3).
 */

export const ENTRY_CRITERIA = [
  { code: "EN-1", label: "Tüm zorunlu alanlar dolu; temel iyi-biçimlilik (Syntax/Structure) geçti" },
  { code: "EN-2", label: "Yazar öz-denetimi (validation) çalıştırıldı; bariz FAIL yok" },
  { code: "EN-3", label: "≥1 Learning Objective ve ≥1 Concept bağı mevcut" },
  { code: "EN-4", label: "Olgular Fact Node'a bağlı (satır içi kopya yok)" },
  { code: "EN-5", label: "Duplicate Prevention Check geçildi" },
  { code: "EN-6", label: "(AI içerik) AI pre-validation geçildi; traceability bağları hazır" },
  { code: "EN-7", label: "(AI içerik) Çıktı bir başarı içeriğidir — bir başarısızlık sinyali DEĞİLDİR (hard gate)" },
] as const;
export type EntryCriterionCode = (typeof ENTRY_CRITERIA)[number]["code"];

export const EXIT_CRITERIA = [
  { code: "EX-1", label: "Üç katmanlı validation PASS (tüm Mandatory)" },
  { code: "EX-2", label: "Tüm Acceptance Criteria karşılandı" },
  { code: "EX-3", label: "Definition of Done tamamlandı" },
  { code: "EX-4", label: "Editoryal DoD karşılandı" },
  { code: "EX-5", label: "Bağımsız insan reviewer onayı alındı (four-eyes)" },
  { code: "EX-6", label: "(AI içerik) traceability insan tarafından teyit edildi" },
  { code: "EX-7", label: "İçerik-tutarlılık kuralları (M-03…M-07) otomatik validation ile doğrulandı" },
] as const;
export type ExitCriterionCode = (typeof EXIT_CRITERIA)[number]["code"];

export interface EntryGateResult {
  readonly passed: boolean;
  readonly failedCriteria: readonly EntryCriterionCode[];
}

export interface ExitGateResult {
  readonly passed: boolean;
  readonly failedCriteria: readonly ExitCriterionCode[];
}

export type SubmitReviewOutcomeInput = Omit<ReviewRecord, "id" | "createdAt">;

/** Review §21.2: kaynak (Fact/Concept) hatası keşfi review'u SONUÇLANDIRMAZ, askıya alır ve eskalasyon açar */
export interface SourceDefectEscalation {
  readonly contentRef: string;
  readonly reason: string;
  readonly escalatedTo: "unit_owner" | "domain_owner";
}

export interface ReviewService {
  /** `EN-7` dâhil — AI başarısızlık sinyalleri review kuyruğuna HİÇ girmez (hard gate) */
  assertEntry(contentRef: string): Promise<EntryGateResult>;
  assertExit(contentRef: string): Promise<ExitGateResult>;
  /**
   * P2-N — `assertExit`in sürüm-hedefli KARDEŞİ (P2-L'nin `runForVersion`
   * deseniyle AYNI: AYRI, adı farklı bir metot; `assertExit`in imzası/
   * mevcut-durum hedefleme davranışı DEĞİŞMEDİ). `assertExit` HER ZAMAN
   * `block.latest_published_version`in (veya hiç yayınlanmamışsa `null`in)
   * işaret ettiği içeriği değerlendirir — bu, bir Block'un İLK incelemesi
   * (henüz hiç yayınlanmamış) veya yayın SONRASI bir aday sürümü için
   * YANLIŞ hedefi kontrol eder. `phase` KASITLI OLARAK zorunlu, çıkarılmış
   * DEĞİL (P2-L V3 gerekçesiyle AYNI): ilk-yayın adayı için "review",
   * yayın-sonrası güncelleme adayı için "update" (Architecture §8.7) —
   * çağıran BUNU bilir, `Block.status`tan SESSİZCE çıkarım YAPILMAZ.
   */
  assertExitForVersion(contentRef: string, contentVersion: SemanticVersion, phase: ValidationPhase): Promise<ExitGateResult>;
  /** Dört-göz ilkesi: yazar kendi içeriğinin tek reviewer'ı olamaz (Content Spec §17.3; Review §6.1) */
  submitOutcome(input: SubmitReviewOutcomeInput, actingAs: Role): Promise<Result<ReviewRecord, InvalidReviewSubmission>>;
  /** Rework, `draft`'a dönüştür; yeni bir durum DEĞİLDİR (Review §5.2) */
  outcomeToNextStatus(outcome: ReviewOutcome): "published" | "draft" | "rejected";
  openSourceDefectEscalation(input: SourceDefectEscalation, actingAs: Role): Promise<void>;
}

/**
 * P2-D — `author_unknown` eklendi: `block_version.created_by` migration
 * 0035 öncesi tarihi satırlar için `NULL` olabilir (bilerek uydurulmadı,
 * bkz. migration dosyası). Bu durumda dört-göz İSPATLANAMAZ — ama bunu
 * `reviewer_is_author` ile ETİKETLEMEK yanlış/yanıltıcı olurdu (o, "aynı
 * kişi" anlamına gelir; bu, "bilinmiyor" anlamına gelir). Fail-closed:
 * ikisi de reddeder, ama NEDENİ dürüstçe ayrı tipli bir değerdir.
 *
 * P2-M.1 — `"exit_gate_not_passed"` KALDIRILDI: `submitOutcome` artık genel
 * yayın uygunluğunu (`assertExit`) DEĞİL, yalnızca insan kararının GEÇERLİ
 * biçimde kaydedilip kaydedilemediğini (dört-göz) temsil eder — bu ikisini
 * TEK bir sonuç tipinde karıştırmak Section 9'un "belirsiz sonuç" riskiydi.
 * Genel uygunluk sorusu, ZATEN ayrı, halka açık `assertExit`/`assertReviewExit`
 * ile SORULUR (bkz. `DrizzleReviewService.submitOutcome` doc'u).
 */
export interface InvalidReviewSubmission {
  readonly reason: "reviewer_is_author" | "author_unknown";
}
