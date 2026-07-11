/**
 * Knowledge Engine — sabit numaralandırmalar (state machine'ler).
 *
 * Technical Architecture §3.2 "Enumerations (state machines — `pgEnum`)"
 * tablosunun birebir transkripsiyonu. Bu değer kümeleri dondurulmuş
 * (frozen) kaynaklardan gelir; burada yeniden yorumlanmaz, yalnızca
 * TypeScript tip sistemine taşınır. Blok tipi ve edge tipi kayıt
 * defterleri (Governance onayıyla genişleyebilir) kasıtlı olarak bu
 * dosyada YOKTUR — Architecture §3.2 bunları `text` + `check` olarak,
 * yani ratifiye edilmiş bir kayıt defterinden okunacak şekilde tanımlar;
 * o kayıt defteri, ilgili domain modülüyle (edges.ts / block-types.ts)
 * birlikte ileriki bir sprintte eklenecektir (bkz. Sprint 0 raporu).
 */

function makeGuard<T extends string>(values: readonly T[]) {
  return (value: string): value is T => (values as readonly string[]).includes(value);
}

/** Content Spec §17.1 — içerik yaşam döngüsü durumu, tam sıra */
export const KE_STATUS_VALUES = [
  "draft",
  "review",
  "approved",
  "published",
  "deprecated",
  "archived",
] as const;
export type KeStatus = (typeof KE_STATUS_VALUES)[number];
export const isKeStatus = makeGuard(KE_STATUS_VALUES);

/** Content Spec §7.3, §10.2 — sabit beş alan (Governance-genişletilebilir bir kayıt defteri DEĞİL) */
export const KE_SUBJECT_VALUES = ["matematik", "tarih", "cografya", "vatandaslik", "turkce"] as const;
export type KeSubject = (typeof KE_SUBJECT_VALUES)[number];
export const isKeSubject = makeGuard(KE_SUBJECT_VALUES);

/** Content Spec §9.4 — Version Pinning çözümleme modu */
export const RESOLUTION_MODE_VALUES = ["pinned", "tracking"] as const;
export type ResolutionMode = (typeof RESOLUTION_MODE_VALUES)[number];
export const isResolutionMode = makeGuard(RESOLUTION_MODE_VALUES);

/** Block Types §5.10 — Knowledge Plane / Meta-Content (Control) Plane */
export const BLOCK_PLANE_VALUES = ["knowledge", "meta_content"] as const;
export type BlockPlane = (typeof BLOCK_PLANE_VALUES)[number];
export const isBlockPlane = makeGuard(BLOCK_PLANE_VALUES);

/** Content Spec §3.3 — edge taksonomi katmanı (rezerve kenarlar burada temsil edilmez, kullanılamazlar) */
export const EDGE_TAXONOMY_TIER_VALUES = ["core", "extended"] as const;
export type EdgeTaxonomyTier = (typeof EDGE_TAXONOMY_TIER_VALUES)[number];
export const isEdgeTaxonomyTier = makeGuard(EDGE_TAXONOMY_TIER_VALUES);

/** Validation §6, §9.1.4.1 — doğrulama sonucu türü */
export const VALIDATION_RESULT_KIND_VALUES = ["pass", "warn", "fail", "not_evaluated"] as const;
export type ValidationResultKind = (typeof VALIDATION_RESULT_KIND_VALUES)[number];
export const isValidationResultKind = makeGuard(VALIDATION_RESULT_KIND_VALUES);

/** Review §17 — inceleme sonucu */
export const REVIEW_OUTCOME_VALUES = ["approve", "rework", "reject"] as const;
export type ReviewOutcome = (typeof REVIEW_OUTCOME_VALUES)[number];
export const isReviewOutcome = makeGuard(REVIEW_OUTCOME_VALUES);

/** Content Spec §19.5 — Fact Node oynaklık katmanı (revalidation zamanlaması için) */
export const VOLATILITY_TIER_VALUES = ["stable", "slow", "fast"] as const;
export type VolatilityTier = (typeof VOLATILITY_TIER_VALUES)[number];
export const isVolatilityTier = makeGuard(VOLATILITY_TIER_VALUES);

/** Content Spec §7.5 — Concept Lifecycle altı operasyon */
export const CONCEPT_LIFECYCLE_OP_VALUES = [
  "rename",
  "alias",
  "merge",
  "split",
  "deprecate",
  "redirect",
] as const;
export type ConceptLifecycleOp = (typeof CONCEPT_LIFECYCLE_OP_VALUES)[number];
export const isConceptLifecycleOp = makeGuard(CONCEPT_LIFECYCLE_OP_VALUES);

/** Content Spec §17.6; Block Types §5.14 — Duplicate Prevention Check sonucu */
export const DUPLICATE_CHECK_OUTCOME_VALUES = [
  "none",
  "exact",
  "semantic_soft_gate",
  "concept_alias",
] as const;
export type DuplicateCheckOutcome = (typeof DUPLICATE_CHECK_OUTCOME_VALUES)[number];
export const isDuplicateCheckOutcome = makeGuard(DUPLICATE_CHECK_OUTCOME_VALUES);

/** Governance §11 — RFC aşamaları (Architecture §11.2) */
export const RFC_STAGE_VALUES = [
  "draft",
  "review",
  "consistency_check",
  "decision",
  "adr",
  "apply_fan_out",
  "release",
] as const;
export type RfcStage = (typeof RFC_STAGE_VALUES)[number];
export const isRfcStage = makeGuard(RFC_STAGE_VALUES);

/** Governance §17.1 — fan-out kapsamına göre belirlenen sürüm dağıtım türü */
export const RELEASE_TYPE_VALUES = ["independent", "coordinated"] as const;
export type ReleaseType = (typeof RELEASE_TYPE_VALUES)[number];
export const isReleaseType = makeGuard(RELEASE_TYPE_VALUES);
