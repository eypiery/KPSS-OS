import type { ConceptId, FactNodeId, LearningObjectiveId } from "@/domain/knowledge-engine/shared/ids";
import type { Concept, FactNode, LearningObjective } from "@/domain/knowledge-engine/shared/entities";
import type { KeSubject } from "@/domain/knowledge-engine/shared/enums";
import type { AiSignal } from "@/domain/knowledge-engine/shared/ai-signals";

/**
 * Knowledge Engine — AI pipeline paylaşılan tipleri.
 *
 * AI Authoring Contract'ın kapalı kümelerinin (§8.1 Deterministic
 * Derivation koşulları, §19 PRE-1..8, §26 OC-1..10) birebir
 * transkripsiyonu. Bu dosya kural İÇERİĞİNİ (bir kontrolün NASIL
 * yürütüleceğini) taşımaz — yalnızca kapalı kümenin kimliklerini ve
 * etiketlerini, ilgili arayüzleri tipleyebilmek için taşır. Gerçek
 * kontrol mantığı (business logic) bu sprintin kapsamı dışıdır (madde 23).
 */

// ---------------------------------------------------------------------------
// Grounding Set — AI Contract §3, §14.7; Architecture §9.2 INPUT/GROUNDING SET
// ---------------------------------------------------------------------------

export interface GroundingSetRequest {
  readonly targetLearningObjectiveIds: readonly LearningObjectiveId[];
  readonly conceptIds: readonly ConceptId[];
  readonly factNodeIds: readonly FactNodeId[];
  /** Ratifiye Block Type kayıt defterinden bir id (Block Types §3) */
  readonly targetBlockType: string;
  readonly subject: KeSubject;
}

/** Yalnızca KG-kaynaklı doğrulanmış birimler (AI Contract §3.1–§3.2) */
export interface GroundingSet {
  readonly factNodes: readonly FactNode[];
  readonly concepts: readonly Concept[];
  readonly learningObjectives: readonly LearningObjective[];
}

export interface GeneratedBlockDraft {
  readonly blockType: string;
  /** İçerik gövdesi — JSON yapısı dondurulmuş belgelerin kapsamı dışıdır (Content Spec §1.4) */
  readonly body: unknown;
  readonly factNodeRefs: readonly FactNodeId[];
}

// ---------------------------------------------------------------------------
// Deterministic Derivation — AI Contract §8.1; Block Types §5.12 (dört koşul)
// ---------------------------------------------------------------------------

export const DERIVATION_CONDITIONS = ["deterministic", "verifiable", "entailed", "marked"] as const;
export type DerivationCondition = (typeof DERIVATION_CONDITIONS)[number];

export interface DerivedValueCandidate {
  readonly expression: string;
  readonly sourceFactNodeIds: readonly FactNodeId[];
  readonly operation: string;
}

export interface DerivationVerdict {
  readonly satisfied: Readonly<Record<DerivationCondition, boolean>>;
  /** Dört koşulun TAMAMI sağlanmadan türetime izin verilmez */
  readonly allowed: boolean;
}

// ---------------------------------------------------------------------------
// Pre-Validation — AI Contract §19 (PRE-1..8)
// ---------------------------------------------------------------------------

export const PRE_VALIDATION_CHECKS = [
  { code: "PRE-1", label: "Her olgu bir Fact Node'a izlenebiliyor mu?" },
  { code: "PRE-2", label: "Grounding Set dışı bilgi var mı?" },
  { code: "PRE-3", label: "Terimler kanonik mi?" },
  { code: "PRE-4", label: "Tip-özel zorunlu alanlar dolu mu?" },
  { code: "PRE-5", label: "Editoryal kurallar (ton/dil/biçim) geçildi mi?" },
  { code: "PRE-6", label: "Deterministic Derivation dört koşulu sağlıyor mu?" },
  { code: "PRE-7", label: "Referanslar çözülüyor mu?" },
  { code: "PRE-8", label: "Çelişen olgu var mı?" },
] as const;
export type PreValidationCode = (typeof PRE_VALIDATION_CHECKS)[number]["code"];

export interface PreValidationReport {
  readonly results: ReadonlyArray<{ readonly code: PreValidationCode; readonly passed: boolean }>;
  readonly passed: boolean;
}

// ---------------------------------------------------------------------------
// Output Contract — AI Contract §26 (OC-1..10)
// ---------------------------------------------------------------------------

export const OUTPUT_CONTRACT_ITEMS = [
  { code: "OC-1", label: "Çıktıdaki her olgu bir Grounding Set Fact Node'una izlenebilir" },
  { code: "OC-2", label: "Sıfır hallucination" },
  { code: "OC-3", label: "Tam olarak bir Block Type ve o tipin kurallarına uyum" },
  { code: "OC-4", label: "Terimler kanonik (Concept Registry)" },
  { code: "OC-5", label: "Editoryal kurallara uyum (ton/dil/biçim/blacklist/escape hatch)" },
  { code: "OC-6", label: "Kanonik değerler verbatim; Deterministic Derivation koşullarıyla ve 'derived' işaretli" },
  { code: "OC-7", label: "≥1 Learning Objective bağı" },
  { code: "OC-8", label: "Pedagojik eşikler" },
  { code: "OC-9", label: "Duplicate Prevention'a tabi" },
  { code: "OC-10", label: "Çıktı, insan review ve sistem validation'ından muaf değil olarak işaretli" },
] as const;
export type OutputContractCode = (typeof OUTPUT_CONTRACT_ITEMS)[number]["code"];

export interface AiOutputContract {
  readonly draft: GeneratedBlockDraft;
  readonly satisfiedItems: readonly OutputContractCode[];
  /** OC-10 — daima `true`; AI kendi çıktısını asla "onaylı" ilan edemez (AI Contract §26.2) */
  readonly reviewPending: true;
}

// ---------------------------------------------------------------------------
// Failure — AI Contract §21 (kapalı sinyal kümesi, bkz. shared/ai-signals.ts)
// ---------------------------------------------------------------------------

export interface AiFailure {
  readonly signal: AiSignal;
  readonly detail: string;
}
