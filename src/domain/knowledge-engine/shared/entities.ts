import type {
  AdrId,
  AuditLogId,
  BlockId,
  ConceptId,
  DuplicateCheckId,
  EdgeId,
  ExceptionRecordId,
  FactNodeId,
  GlossaryEntryId,
  GovernanceEventId,
  LearningObjectiveId,
  OverrideRecordId,
  PageId,
  ReviewRecordId,
  RfcId,
  StaleDependencyQueueId,
  UserId,
} from "./ids";
import type {
  ConceptLifecycleOp,
  DuplicateCheckOutcome,
  EdgeTaxonomyTier,
  BlockPlane,
  KeStatus,
  KeSubject,
  ResolutionMode,
  ReviewOutcome,
  RfcStage,
  VolatilityTier,
} from "./enums";
import type { Role } from "./roles";
import type { ValidationCategory, ValidationLevel } from "./validation-report";

/**
 * Knowledge Engine — domain varlık şekilleri.
 *
 * Technical Architecture §3.3 "Core tables" (ve §3.1 konvansiyonları)
 * birebir transkripsiyondur — burada hiçbir sütun icat edilmez, hiçbiri
 * atlanmaz. Bu, DB şeması (Drizzle/SQL) DEĞİLDİR (o iş bu sprintte
 * kapsam dışıdır, madde 20–21); yalnızca repository/service arayüzlerini
 * tipleyebilmek için domain katmanında yaşayan saf TS şekilleridir.
 * DB şeması sprinti bu şekilleri Drizzle tablolarına eşleyecektir.
 *
 * `SemanticVersion` biçimi Content Spec §9.3 (MAJOR.MINOR.PATCH); `scope`
 * yalnızca Block/Page/Glossary üzerinde bulunur — Fact Node ve Concept
 * lokal-bağımsızdır (Content Spec §21.4; Architecture R2-01).
 */

export type SemanticVersion = string;
export type IsoTimestamp = Date;

/** Content Spec §18.5 — sahiplenilen içerik agregatlarının ortak sahiplik alanları */
export interface OwnedContent {
  readonly unitOwnerId: UserId;
  readonly domainOwnerId: UserId;
  readonly createdAt: IsoTimestamp;
  readonly updatedAt: IsoTimestamp;
}

// ---------------------------------------------------------------------------
// Concept Registry — Content Spec §7, §7.5
// ---------------------------------------------------------------------------

export interface Concept extends OwnedContent {
  readonly id: ConceptId;
  readonly canonicalName: string;
  /** En fazla 2 cümle (Content Spec §7.3) */
  readonly shortDefinition: string;
  readonly subject: KeSubject;
  readonly lifecycleStatus: KeStatus;
}

export interface ConceptAlias {
  readonly conceptId: ConceptId;
  readonly alias: string;
}

export interface ConceptLifecycleEvent {
  readonly conceptId: ConceptId;
  readonly op: ConceptLifecycleOp;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly actor: UserId;
  readonly reason: string;
  readonly createdAt: IsoTimestamp;
}

/** M-09: tek sıçrama derinliğinde, döngüsüz (Content Spec §7.5) */
export interface ConceptRedirect {
  readonly fromConceptId: ConceptId;
  readonly toConceptId: ConceptId;
}

// ---------------------------------------------------------------------------
// Terminology (Lexical Index) — Glossary §4, §10
// ---------------------------------------------------------------------------

export interface GlossaryEntry {
  readonly id: GlossaryEntryId;
  readonly surfaceTerm: string;
  readonly conceptRef: ConceptId;
  readonly role: "canonical" | "alias";
  readonly scope: string;
  readonly subjectContext: KeSubject;
}

// ---------------------------------------------------------------------------
// Knowledge Graph — Fact Node — Content Spec §4.5, §6.4
// ---------------------------------------------------------------------------

/**
 * Kanonik kaynak — `FactNode` üzerinde ALAN DEĞİLDİR (B-2 çözümü, Technical
 * Architecture §2.1, §3.3 güncellemesi). Bir Fact Node'un kanonik kaynağı,
 * o olguyu `cited_fact_nodes` ile atıf yapan bir `reference` bloğu
 * (`source_identity` = ad + otorite + tarih, REF-01/REF-02; Block Types
 * §6.7) ile temsil edilir; varlığı/geçerliliği `M-05` doğrulama kuralıyla
 * güvence altına alınır. Yön kaynak→olgu'dur (reference bloğu tarafında),
 * bu yüzden `FactNode` şeklinde saklı bir işaretçi gerekmez.
 */
export interface FactNode extends OwnedContent {
  readonly id: FactNodeId;
  readonly conceptId: ConceptId;
  readonly volatilityTier: VolatilityTier;
  /** Türetilmiş işaretçi — gerçek kaynak `factNodeVersion` satırlarıdır (Architecture §3.4) */
  readonly latestPublishedVersion: SemanticVersion | null;
}

export interface FactNodeVersion {
  readonly factNodeId: FactNodeId;
  readonly version: SemanticVersion;
  readonly canonicalValue: string;
  readonly createdAt: IsoTimestamp;
}

// ---------------------------------------------------------------------------
// Knowledge Graph — Block — Content Spec §8; Block Types §3, §5
// ---------------------------------------------------------------------------

export interface Block extends OwnedContent {
  readonly id: BlockId;
  /** Ratifiye Block Type kayıt defterinden bir id (Block Types §3) — kayıt defteri Sprint 0 kapsamı dışıdır */
  readonly type: string;
  readonly plane: BlockPlane;
  readonly subject: KeSubject;
  readonly status: KeStatus;
  readonly scope: string;
  readonly latestPublishedVersion: SemanticVersion | null;
  /** `supports_ref` — binding field, graph edge DEĞİLDİR (Block Types §5.1, §5.13) */
  readonly supportsRef: BlockId | null;
}

export interface BlockVersion {
  readonly blockId: BlockId;
  readonly version: SemanticVersion;
  /** Tipe özgü zorunlu alanlar `body` içinde yaşar (Content Spec §1.4 — JSON yapısı dondurulmuş belgelerin kapsamı dışıdır) */
  readonly body: unknown;
  readonly createdAt: IsoTimestamp;
  /**
   * P2-D (migration 0035) — bu SÜRÜMÜ oluşturan sunucu-türetilmiş kimlik
   * (dört-göz ilkesi için, Content Spec §17.3). `null` YALNIZCA migration
   * ÖNCESİ var olan tarihi satırlar için (bilinmiyor — uydurulmadı); yeni
   * yazımlar her zaman gerçek bir `UserId` taşımalıdır (servis katmanı
   * zorunlu kılar).
   */
  readonly createdBy: UserId | null;
}

export interface BlockLearningObjective {
  readonly blockId: BlockId;
  readonly learningObjectiveId: LearningObjectiveId;
}

export interface BlockConcept {
  readonly blockId: BlockId;
  readonly conceptId: ConceptId;
}

export interface BlockFactRef {
  readonly blockId: BlockId;
  readonly factNodeId: FactNodeId;
  readonly resolutionMode: ResolutionMode;
}

// ---------------------------------------------------------------------------
// Learning Objective — Content Spec §5
// ---------------------------------------------------------------------------

/**
 * Full Red Team Finding 8: Architecture §3.1'in kendi metni sahiplenilen
 * içerik agregatlarını "Fact Node, Concept, Block, Page, Learning
 * Objective" olarak beşli sayar (bkz. `db/schema/knowledge-engine/
 * common.ts` ve `learning-objective.ts`nin aynı metni birebir alıntılayan
 * yorumları) — DB şeması bunu doğru uygular (`keOwnedColumns()`), ama bu
 * domain tipi `OwnedContent`'i EKSİK transcribe etmişti (`Concept`/`Block`/
 * `Page` hepsi `extends OwnedContent`, bu tek başınaydı). Düzeltildi.
 */
export interface LearningObjective extends OwnedContent {
  readonly id: LearningObjectiveId;
  readonly actionVerb: string;
  readonly conceptId: ConceptId;
  readonly condition: string | null;
  readonly criterion: string;
}

// ---------------------------------------------------------------------------
// Edge — Content Spec §3.3
// ---------------------------------------------------------------------------

export interface Edge {
  readonly id: EdgeId;
  readonly fromId: string;
  readonly toId: string;
  /** Ratifiye edge tipi (core/extended) — rezerve isimler asla persist edilemez (Content Spec §3.3) */
  readonly edgeType: string;
  readonly taxonomyTier: EdgeTaxonomyTier;
}

// ---------------------------------------------------------------------------
// Page — Content Spec §10
// ---------------------------------------------------------------------------

export interface Page extends OwnedContent {
  readonly id: PageId;
  readonly status: KeStatus;
  readonly scope: string;
}

export interface PageLearningObjective {
  readonly pageId: PageId;
  readonly learningObjectiveId: LearningObjectiveId;
}

export interface PageBlock {
  readonly pageId: PageId;
  readonly blockId: BlockId;
  readonly blockVersion: SemanticVersion;
  readonly position: number;
  readonly resolutionMode: ResolutionMode;
}

/** Control Plane kompozisyonu — quiz yalnızca published `assessment` bloklarını kompoze eder (QIZ-01/02/03) */
export interface QuizAssessment {
  readonly quizBlockId: BlockId;
  readonly assessmentBlockId: BlockId;
  readonly position: number;
}

/** `summary` gibi Derived Block'lar için kaynak bağımlılığı (Block Types §5.11) */
export interface DerivedSource {
  readonly derivedBlockId: BlockId;
  readonly sourceBlockId: BlockId;
}

// ---------------------------------------------------------------------------
// Operasyonel — Content Spec §9.5, §17.6; Validation §7.0, §11; Review §24
// ---------------------------------------------------------------------------

export interface StaleDependencyQueueEntry {
  readonly id: StaleDependencyQueueId;
  readonly refSource: string;
  readonly target: string;
  readonly pinnedVersion: SemanticVersion;
  readonly latestVersion: SemanticVersion;
  readonly changeMagnitude: "major" | "minor" | "patch";
  readonly ownerId: UserId;
  readonly slaState: string;
}

export interface DuplicateCheckResult {
  readonly id: DuplicateCheckId;
  readonly outcome: DuplicateCheckOutcome;
}

/** Validation §7.0 — `VAL-####` ↔ kaynak kod eşlemesi (kural İÇERİĞİ değil, yalnızca eşleme) */
export interface ValidationRuleEntry {
  readonly valId: string;
  readonly sourceCode: string;
  readonly level: ValidationLevel;
  readonly category: ValidationCategory;
  readonly overridable: boolean;
}

export interface ReviewRecord {
  readonly id: ReviewRecordId;
  readonly contentRef: string;
  readonly contentVersion: SemanticVersion;
  readonly reviewerId: UserId;
  readonly outcome: ReviewOutcome;
  readonly violatedCodes: readonly string[];
  readonly ruleVersions: string;
  readonly createdAt: IsoTimestamp;
}

export interface Rfc {
  readonly id: RfcId;
  readonly stage: RfcStage;
  readonly proposedBy: UserId;
  readonly createdAt: IsoTimestamp;
}

export interface Adr {
  readonly id: AdrId;
  readonly rfcId: RfcId;
  readonly createdAt: IsoTimestamp;
}

export interface ExceptionRecord {
  readonly id: ExceptionRecordId;
  /** `VAL-####` — non-overridable kurallar için asla oluşturulamaz (Validation §12.2.1) */
  readonly rule: string;
  readonly scope: string;
  readonly reason: string;
  readonly approverId: UserId;
  /** Açık uçlu istisna YASAKTIR (Governance §14.1.1) */
  readonly reviewDate: IsoTimestamp;
}

export interface OverrideRecord {
  readonly id: OverrideRecordId;
  readonly rule: string;
  readonly scope: string;
  readonly reason: string;
  readonly approverId: UserId;
  readonly reviewDate: IsoTimestamp;
}

export interface AuditLogEntry {
  readonly id: AuditLogId;
  readonly ruleRef: string;
  readonly actorId: UserId;
  readonly action: string;
  readonly createdAt: IsoTimestamp;
}

/**
 * P2-F (migration 0036) — `audit_log`in `rule_ref`i GERÇEK bir FK'dır
 * (`validation_rule.val_id`e); bu yüzden `VAL-####`e bağlı OLMAYAN
 * governance eylemleri (ör. sahiplik devri, Content Spec §18.5) için
 * KULLANILAMAZ (sahte/yanlış bir `VAL-####` icat etmek yerine dürüstçe
 * AYRI bir kalıcı kayıt ilkesi). `GovernanceEvent` bu boşluğu KASITLI
 * OLARAK minimal kapatır — genel bir event-sourcing sistemi DEĞİLDİR,
 * yalnızca "hangi governance eylemi, hangi entity'ye, kim tarafından,
 * ne taşıyarak uygulandı" sorusunu append-only kaydeder. `entityRef`
 * `validation_result.entity_ref` ile AYNI gerekçeyle KASITLI OLARAK FK
 * DEĞİLDİR (polimorfik — concept/fact_node/block/page/learning_objective
 * herhangi biri olabilir, bkz. `entity-ref.ts`).
 */
export interface GovernanceEvent {
  readonly id: GovernanceEventId;
  readonly eventType: string;
  readonly entityRef: string;
  readonly actorUserId: UserId;
  readonly actorRole: Role;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly createdAt: IsoTimestamp;
}

/** Content Spec §19.7 — orphan/ownerless/stale/broken-ref sayaçları */
export interface ContentHealthMetric {
  readonly orphanCount: number;
  readonly ownerlessCount: number;
  readonly staleCount: number;
  readonly brokenRefCount: number;
  readonly measuredAt: IsoTimestamp;
}
