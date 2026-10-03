/**
 * @fileoverview Public library surface of the Read API & Operational Projections
 * capability (W4-B — the consumer-side reliability SUBSTRATE). A barrel of library
 * exports ONLY: there is no HTTP server, no worker loop and no process entrypoint that
 * starts consuming events here, and no real source is bound.
 */

export { resolveReadApiConfig, resolveReadApiDatabaseUrl, resolveEventBackboneDatabaseUrl } from "./config.js";
export type { ReadApiRuntimeConfig } from "./config.js";
export { createReadApiDbClient, createBackboneClient, checkReadApiDbHealth } from "./db/client.js";
export { runReadApiMigrations, migrateReadApiDb } from "./db/migrate.js";

export * from "./projection/model.js";
export * from "./projection/errors.js";
export { sanitizeReason, MAX_REASON_LENGTH } from "./projection/sanitize.js";
export {
  defineOrderedSourceBinding,
  extractOrderedEvent,
  type EventSubscription,
  type ExtractionResult,
  type OrderedSourceBinding,
  type OrderedSourceBindingSpec,
  type TransportMessage,
} from "./projection/ordered-source.js";
export {
  applyOrderedEvent,
  attachSnapshotAtWatermark,
  quarantineUnroutableEvent,
  redriveQuarantinedEvent,
  type ApplyOptions,
  type ApplyOutcome,
  type AttachOptions,
  type AttachOutcome,
  type BlockedBy,
  type RedriveOptions,
  type RedriveOutcome,
  type UnroutableQuarantineOptions,
} from "./projection/apply-engine.js";
export { L4_TABLE_INVENTORY, fenceAndPurgeUser, type PurgeOptions, type PurgeResult, type UserPurger } from "./projection/subject-fence.js";
export {
  getProjectionStats,
  getStreamFreshness,
  type ProjectionStats,
  type StatsFilter,
  type StreamFreshness,
} from "./projection/observability.js";

export { BackboneReader, type BackboneMessage } from "./backbone/backbone-reader.js";
export {
  consumeBatchOnce,
  type BoundSource,
  type ConsumeBatchOptions,
  type ConsumeBatchResult,
  type ConsumerFailpoints,
} from "./backbone/consumer-batch.js";
