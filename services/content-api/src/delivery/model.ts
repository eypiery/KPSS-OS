/**
 * W6-A model, handed off to W6-D (WAVE6_EXECUTION_BRIEF §3.5, §4 W6-D): the generation-store model is now a set of
 * RE-EXPORTS of the registered W6-C contract (`contracts/schema/shared/content-delivery.v1.json` → the generated shapes
 * and the runtime constants of `packages/contracts/src/content-delivery-contracts.ts`, both via `@kpss/contracts`).
 *
 * The local names W6-A introduced are kept as aliases so every store module, the g0 builder and the R2 slices keep their
 * imports; no shape is declared here any more. The only local value is {@link G0_CREATED_AT}, a content-api constant of
 * the reproducible baseline (the schema only describes it in prose).
 *
 * Data-free: no `@kpss/study-content` import (the HTTP server must never load the answer-bearing corpus through here).
 */

import {
  CONTENT_DELIVERY_MANIFEST_VERSION,
  CONTENT_DELIVERY_POINTER_VERSION,
  DELIVERY_CATALOG_LOGICAL_KEY,
  DELIVERY_KE_PROJECTION_VERSION,
  DELIVERY_SECURE_ARTIFACT_KINDS,
  DELIVERY_SECURE_GAME_POOL_LOGICAL_KEY,
  DELIVERY_SUBSCRIBED_EVENT_TYPES,
  deliveryVisibilityOf,
  type DeliveryArtifactKind,
  type DeliveryCatalogArtifact,
  type DeliverySecureGamePoolArtifact,
  type DeliveryTopicArtifact,
  type KeContentVersionDeliveryArtifact,
  type LearnerQuestionDeliveryArtifact,
  type generated,
} from "@kpss/contracts";

export type {
  DeliveryArtifactKind,
  DeliveryBackboneCursor,
  DeliveryBackboneCursors,
  DeliveryCatalogArtifact,
  DeliveryCatalogSubject,
  DeliveryCatalogTopic,
  DeliveryContentVersion,
  DeliveryEntryStatus,
  DeliveryGamePoolAnswerShape,
  DeliveryGamePoolItem,
  DeliveryManifest,
  DeliveryManifestEntry,
  DeliveryManifestOrigin,
  DeliveryManifestSources,
  DeliveryPointer,
  DeliverySecureGamePoolArtifact,
  DeliveryTopicArtifact,
  DeliveryTopicSection,
  DeliveryVisibility,
  KeContentVersionDeliveryArtifact,
  LearnerQuestionDeliveryArtifact,
} from "@kpss/contracts";

export {
  DELIVERY_ARTIFACT_KINDS,
  DELIVERY_ENTRY_STATUSES,
  DELIVERY_MANIFEST_ORIGINS,
  DELIVERY_VISIBILITIES,
} from "@kpss/contracts";

/** `DeliveryManifest.manifestVersion` (= `CONTENT_DELIVERY_MANIFEST_VERSION`). */
export const DELIVERY_MANIFEST_VERSION = CONTENT_DELIVERY_MANIFEST_VERSION;
/** `DeliveryPointer.pointerVersion` (= `CONTENT_DELIVERY_POINTER_VERSION`). */
export const DELIVERY_POINTER_VERSION = CONTENT_DELIVERY_POINTER_VERSION;
/** The KE delivery projection version a `ke_content_version` entry carries (T9; = `DELIVERY_KE_PROJECTION_VERSION`). */
export const KE_DELIVERY_PROJECTION_VERSION = DELIVERY_KE_PROJECTION_VERSION;
/** The fixed seal / switch time of the reproducible baseline generation g0 (§4 W6-A). */
export const G0_CREATED_AT = "1970-01-01T00:00:00.000Z" as const;

/** Kinds that are ALWAYS server-only (D-W6-13): stored under `secure/`, answered 404 by every public route. */
export const SECURE_ARTIFACT_KINDS: readonly DeliveryArtifactKind[] = DELIVERY_SECURE_ARTIFACT_KINDS;

/** The fixed visibility of a kind (schema-level `if/then` of `DeliveryManifestEntry`; = `deliveryVisibilityOf`). */
export const visibilityForKind = deliveryVisibilityOf;

/** The fixed logical keys of the two singleton baseline kinds. */
export const CATALOG_LOGICAL_KEY = DELIVERY_CATALOG_LOGICAL_KEY;
export const SECURE_GAME_POOL_LOGICAL_KEY = DELIVERY_SECURE_GAME_POOL_LOGICAL_KEY;

/** The two backbone event types the materializer subscribes to (C19 exact-type subscription). */
export const DELIVERY_BACKBONE_EVENT_TYPES = DELIVERY_SUBSCRIBED_EVENT_TYPES;
export type DeliveryBackboneEventType = (typeof DELIVERY_BACKBONE_EVENT_TYPES)[number];

/** One resolved page block of a `ke_content_version` artifact (generated `KeDeliveryResolvedBlock`). */
export type KeDeliveryResolvedBlock = generated.KeDeliveryResolvedBlock;

/** The body type of each artifact kind. */
export interface DeliveryArtifactBodyByKind {
  catalog: DeliveryCatalogArtifact;
  topic: DeliveryTopicArtifact;
  secure_game_pool: DeliverySecureGamePoolArtifact;
  ke_content_version: KeContentVersionDeliveryArtifact;
  learner_question: LearnerQuestionDeliveryArtifact;
}
