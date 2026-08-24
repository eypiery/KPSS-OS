import type {
  Block,
  BlockVersion,
  Concept,
  Edge,
  FactNode,
  FactNodeVersion,
  LearningObjective,
  Page,
  PageBlock,
} from "../shared/entities";

/**
 * `ValidationInput.entityData`in saf (IO'suz) iç şekli.
 *
 * Sprint 0'ın frozen `ValidationInput.entityData: unknown` alanı kasıtlı
 * olarak açık bırakılmıştı ("Sprint 1+'da agregat-özel tiplerle
 * daraltılır"). Bu dosya o daraltmadır — yeni bir repository/service
 * sözleşimi DEĞİLDİR, yalnızca `entityData`nın TASARIM zamanı şeklidir.
 * Snapshot'ı DOLDURMAK (repository okumaları + metin çıkarımı) çağıranın
 * işidir; kural fonksiyonları yalnızca zaten-yüklenmiş bir snapshot
 * üzerinde saf biçimde çalışır (domain katmanı §1.2 "NO IO").
 *
 * `bodyText`/`stepCount`, `BlockVersion.body`nin (JSON, biçimi Content
 * Spec §1.4 gereği implementasyona bırakılmıştır) düz-metin/adım-sayısı
 * ÇIKARIMIdır — bu çıkarımın NASIL yapıldığı bir implementasyon
 * seçimidir (yeni kural değil, mevcut §11.3/§P-05 eşiklerinin ölçüm
 * yöntemi).
 */
export interface BlockSnapshot {
  readonly kind: "block";
  readonly block: Block;
  readonly version: BlockVersion | null;
  readonly bodyText: string | null;
  readonly stepCount: number | null;
  readonly learningObjectiveIds: readonly string[];
  readonly conceptIds: readonly string[];
  readonly factRefs: readonly { readonly factNodeId: string; readonly resolutionMode: string }[];
  readonly supportsRefTargetStatus: string | null;
  readonly outgoingEdges: readonly Edge[];
  readonly incomingEdges: readonly Edge[];
  readonly isAiGenerated: boolean;
  /**
   * P2-M — EG · ED-10 (Editorial §12; Validation L7_EDITORIAL) için gerçek
   * kanıt: bu TAM Block sürümü için Review Workflow'un GERÇEK, dört-göz
   * denetimli `review_record`inde `outcome="approve"` olan EN AZ BİR kayıt
   * var mı. Çağıran (`DrizzleValidationService`) `ReviewRepository.
   * listForContent`i sorgular ve DOLDURUR — kural fonksiyonu (saf, IO'suz)
   * yalnızca bu ÖNCEDEN hesaplanmış alanı okur, kendisi asla DB'ye bakmaz.
   */
  readonly hasHumanEditorialApproval: boolean;
}

export interface ConceptSnapshot {
  readonly kind: "concept";
  readonly concept: Concept;
}

export interface FactNodeSnapshot {
  readonly kind: "fact_node";
  readonly factNode: FactNode;
  readonly version: FactNodeVersion | null;
}

export interface PageSnapshot {
  readonly kind: "page";
  readonly page: Page;
  readonly blocks: readonly PageBlock[];
  readonly blockStatuses: ReadonlyMap<string, string>;
  readonly contradictsPairs: ReadonlySet<string>;
}

export interface LearningObjectiveSnapshot {
  readonly kind: "learning_objective";
  readonly learningObjective: LearningObjective;
}

export type ValidationSnapshot =
  | BlockSnapshot
  | ConceptSnapshot
  | FactNodeSnapshot
  | PageSnapshot
  | LearningObjectiveSnapshot;

export function asSnapshot(entityData: unknown): ValidationSnapshot | null {
  if (
    entityData !== null &&
    typeof entityData === "object" &&
    "kind" in entityData &&
    typeof (entityData as { kind: unknown }).kind === "string"
  ) {
    return entityData as ValidationSnapshot;
  }
  return null;
}
