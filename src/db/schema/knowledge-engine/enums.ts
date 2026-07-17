import { pgEnum } from "drizzle-orm/pg-core";
import {
  KE_STATUS_VALUES,
  KE_SUBJECT_VALUES,
  RESOLUTION_MODE_VALUES,
  BLOCK_PLANE_VALUES,
  EDGE_TAXONOMY_TIER_VALUES,
  VALIDATION_RESULT_KIND_VALUES,
  REVIEW_OUTCOME_VALUES,
  VOLATILITY_TIER_VALUES,
  CONCEPT_LIFECYCLE_OP_VALUES,
  DUPLICATE_CHECK_OUTCOME_VALUES,
  RFC_STAGE_VALUES,
} from "@/domain/knowledge-engine/shared/enums";

/**
 * Knowledge Engine — native PostgreSQL enum'lar (state machine'ler).
 *
 * Technical Architecture §3.2 "Enumerations (state machines — `pgEnum`)"
 * tablosunun birebir gerçeklemesi. Değer listeleri Sprint 0'da dondurulmuş
 * `@/domain/knowledge-engine/shared/enums`'tan içe aktarılır — burada
 * yeniden yazılmaz; böylece TS tipi ile DB enum'u ASLA birbirinden
 * sapamaz (tek kaynak).
 *
 * `duplicate_check_outcome` ve `rfc_stage`, Architecture §3.2'nin dokuz
 * satırlık tablosunda ayrı satır olarak ADLANDIRILMAMIŞTIR; ancak aynı
 * belgenin `duplicate_check.outcome` (§3.3, Content Spec §17.6/Block
 * Types §5.14 — none/exact/semantic-soft-gate/concept-alias) ve
 * `rfc.stage` (§11.2 — Draft→Review→Consistency Check→Decision→ADR→
 * Apply+Fan-Out→Release) kolonları için ZORUNLU kapalı kümelerdir; bu iki
 * enum, Sprint 0'da aynı gerekçeyle türetilmiş ve dondurulmuştur.
 *
 * `release_type` KASITLI OLARAK burada YOKTUR: Architecture §11.5 onu
 * saklanan bir sütun değil, fan-out kapsamından deterministik olarak
 * HESAPLANAN bir değer olarak tanımlar ("the system stores no separate
 * compatibility matrix") — persist edilecek bir alan değildir.
 *
 * Block tipi (`block.type`) ve edge tipi (`edge.edge_type`) kasıtlı
 * olarak pgEnum DEĞİLDİR — Architecture §3.2 ve §4.2 bunları
 * Governance-ratifiye edilebilir, `text` + `check` kayıt defterleri
 * olarak tanımlar (bkz. `block.ts`, `edge.ts`).
 */

export const keStatusEnum = pgEnum("ke_status", KE_STATUS_VALUES);
export const keSubjectEnum = pgEnum("ke_subject", KE_SUBJECT_VALUES);
export const resolutionModeEnum = pgEnum("resolution_mode", RESOLUTION_MODE_VALUES);
export const blockPlaneEnum = pgEnum("block_plane", BLOCK_PLANE_VALUES);
export const edgeTaxonomyTierEnum = pgEnum("edge_taxonomy_tier", EDGE_TAXONOMY_TIER_VALUES);
export const validationResultKindEnum = pgEnum("validation_result_kind", VALIDATION_RESULT_KIND_VALUES);
export const reviewOutcomeEnum = pgEnum("review_outcome", REVIEW_OUTCOME_VALUES);
export const volatilityTierEnum = pgEnum("volatility_tier", VOLATILITY_TIER_VALUES);
export const conceptLifecycleOpEnum = pgEnum("concept_lifecycle_op", CONCEPT_LIFECYCLE_OP_VALUES);
export const duplicateCheckOutcomeEnum = pgEnum("duplicate_check_outcome", DUPLICATE_CHECK_OUTCOME_VALUES);
export const rfcStageEnum = pgEnum("rfc_stage", RFC_STAGE_VALUES);
