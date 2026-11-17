/**
 * W6-A (WAVE6_EXECUTION_BRIEF §4 "W6-A", commit 2) — the generation-store model, mirroring the W6-C neutral schema
 * `contracts/schema/shared/content-delivery.v1.json` field for field (`DeliveryManifest`, `DeliveryManifestEntry`,
 * `DeliveryPointer`, the artifact bodies).
 *
 * Hand-off (§3.5): W6-D turns this file into re-exports of the generated `@kpss/contracts` types in R2. Until then these
 * hand-written mirrors are the store's types; `generation-library.test.ts` validates every g0 file with Ajv against the
 * registered schema, so a drift between this mirror and the schema fails a test, never silently.
 *
 * Data-free: no `@kpss/study-content` import (the HTTP server must never load the answer-bearing corpus through here).
 */

export const DELIVERY_MANIFEST_VERSION = "content-delivery.manifest.v1" as const;
export const DELIVERY_POINTER_VERSION = "content-delivery.pointer.v1" as const;
/** The KE delivery projection version a `ke_content_version` entry carries (T9). */
export const KE_DELIVERY_PROJECTION_VERSION = "ke-delivery-v1" as const;
/** The fixed seal / switch time of the reproducible baseline generation g0 (§4 W6-A). */
export const G0_CREATED_AT = "1970-01-01T00:00:00.000Z" as const;

export const DELIVERY_ARTIFACT_KINDS = ["catalog", "topic", "secure_game_pool", "ke_content_version", "learner_question"] as const;
export type DeliveryArtifactKind = (typeof DELIVERY_ARTIFACT_KINDS)[number];

export const DELIVERY_VISIBILITIES = ["public", "secure"] as const;
export type DeliveryVisibility = (typeof DELIVERY_VISIBILITIES)[number];

export const DELIVERY_MANIFEST_ORIGINS = ["STUDY_CONTENT_BASELINE", "MATERIALIZED"] as const;
export type DeliveryManifestOrigin = (typeof DELIVERY_MANIFEST_ORIGINS)[number];

export const DELIVERY_ENTRY_STATUSES = ["READY", "HELD"] as const;
export type DeliveryEntryStatus = (typeof DELIVERY_ENTRY_STATUSES)[number];

/** Kinds that are ALWAYS server-only (D-W6-13): stored under `secure/`, answered 404 by every public route. */
export const SECURE_ARTIFACT_KINDS: readonly DeliveryArtifactKind[] = ["secure_game_pool", "learner_question"];

/** The fixed visibility of a kind (schema-level `if/then` of `DeliveryManifestEntry`). */
export function visibilityForKind(kind: DeliveryArtifactKind): DeliveryVisibility {
  return SECURE_ARTIFACT_KINDS.includes(kind) ? "secure" : "public";
}

/** The fixed logical keys of the two singleton baseline kinds. */
export const CATALOG_LOGICAL_KEY = "catalog" as const;
export const SECURE_GAME_POOL_LOGICAL_KEY = "secure_game_pool" as const;

/** The two backbone event types the materializer subscribes to (C19 exact-type subscription). */
export const DELIVERY_BACKBONE_EVENT_TYPES = [
  "knowledge_engine.content_version.published",
  "question_bank.question_version.published",
] as const;
export type DeliveryBackboneEventType = (typeof DELIVERY_BACKBONE_EVENT_TYPES)[number];

export interface DeliveryBackboneCursor {
  /** `append_xid` as a DECIMAL string (xid8 exceeds the JSON safe-integer range). */
  appendXid: string;
  eventId: string;
}

export type DeliveryBackboneCursors = Partial<Record<DeliveryBackboneEventType, DeliveryBackboneCursor>>;

export interface DeliveryManifestSources {
  studyContentRevision: string | null;
  backbone: DeliveryBackboneCursors | null;
}

export interface DeliveryManifestEntry {
  artifactKind: DeliveryArtifactKind;
  logicalKey: string;
  visibility: DeliveryVisibility;
  /** sha256(JCS(body)); never null for READY; null only for a HELD entry with nothing deliverable. */
  artifactKey: string | null;
  sourceVersionId: string | null;
  sourcePublishSequence: number | null;
  sourceContentHash: string | null;
  projectionVersion: string | null;
  status: DeliveryEntryStatus;
  heldReason: string | null;
}

export interface DeliveryManifest {
  manifestVersion: typeof DELIVERY_MANIFEST_VERSION;
  generationSequence: number;
  parentManifestKey: string | null;
  createdAt: string;
  origin: DeliveryManifestOrigin;
  sources: DeliveryManifestSources;
  /** Sorted ascending by (artifactKind, logicalKey) as UTF-16 code units; unique per pair. */
  entries: DeliveryManifestEntry[];
}

/** The Class-B pointer `<root>/CURRENT.json`. */
export interface DeliveryPointer {
  pointerVersion: typeof DELIVERY_POINTER_VERSION;
  generationSequence: number;
  manifestKey: string;
  previousManifestKey: string | null;
  pinned: boolean;
  switchedAt: string;
  reason: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// Artifact bodies
// ---------------------------------------------------------------------------------------------------------------------

export interface DeliveryContentVersion {
  version: string;
  revision: string;
  totalQuestions: number;
  totalTopics: number;
}

export interface DeliveryCatalogTopic {
  slug: string;
  title: string;
  itemCount: number;
}

export interface DeliveryCatalogSubject {
  slug: string;
  label: string;
  itemCount: number;
  topics: DeliveryCatalogTopic[];
}

export interface DeliveryCatalogArtifact {
  contentVersion: DeliveryContentVersion;
  totalItems: number;
  totalTopics: number;
  subjects: DeliveryCatalogSubject[];
}

export interface DeliveryTopicSection {
  step: number;
  title: string;
  rule: string;
}

export interface DeliveryTopicArtifact {
  slug: string;
  title: string;
  subjectSlug: string;
  subjectLabel: string;
  itemCount: number;
  sections: DeliveryTopicSection[];
}

export type DeliveryGamePoolAnswerShape = "metin" | "sayi" | "yil" | "tarih";

export interface DeliveryGamePoolItem {
  id: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  correct: string;
  distractors: string[];
  shape: DeliveryGamePoolAnswerShape;
  explanation: { kind: "kural" | "hata"; text: string };
}

/** SERVER-ONLY: the internal-game pool in exact `getQuestionPool()` order (T7). */
export interface DeliverySecureGamePoolArtifact {
  items: DeliveryGamePoolItem[];
}

export interface KeDeliveryResolvedBlock {
  blockId: string;
  blockVersion: string;
  resolutionMode: string;
  contentVersionId: string;
  position: number;
}

/** = the knowledgeEngine.getContentVersionDelivery v1 response, stored verbatim (W6-C / W6-S). */
export interface KeContentVersionDeliveryArtifact {
  contentVersionId: string;
  artifactKind: string;
  artifactId: string;
  publishSequence: number;
  contentHash: string;
  deliveryProjectionVersion: typeof KE_DELIVERY_PROJECTION_VERSION;
  deliveryBody: Record<string, unknown>;
  deliveryHash: string;
  resolvedBlocks: KeDeliveryResolvedBlock[];
}

/** = the questionBank.getLearnerQuestionArtifact v1 response, stored verbatim; SERVER-ONLY in Wave 6 (D-W6-13). */
export interface LearnerQuestionDeliveryArtifact {
  questionVersionId: string;
  questionId: string;
  publishSequence: number;
  rationaleReleasePolicy: string;
  contentHash: string;
  artifact: Record<string, unknown>;
}

/** The body type of each artifact kind. */
export interface DeliveryArtifactBodyByKind {
  catalog: DeliveryCatalogArtifact;
  topic: DeliveryTopicArtifact;
  secure_game_pool: DeliverySecureGamePoolArtifact;
  ke_content_version: KeContentVersionDeliveryArtifact;
  learner_question: LearnerQuestionDeliveryArtifact;
}
