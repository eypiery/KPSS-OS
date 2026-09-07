/**
 * @fileoverview Provider-neutral event envelope and event publishing contracts.
 *
 * M9.2 event-envelope normalization (MIGRATION_ROADMAP §M9.2, PLATFORM_ARCHITECTURE
 * §C9 / §O9–§O11). The M9.1 seven-field envelope is kept as the tolerant-reader
 * base — a legacy envelope still validates — and the M9.2 metadata
 * (`correlationId`, `causationId`, `aggregateType`, `aggregateId`,
 * `aggregateVersion`, `traceparent`, `tracestate`) is added COMPATIBLY as
 * optional-additive (§C12.1). Canonical source of truth is
 * `contracts/schema/shared/event-envelope.v1.json`; this hand-written surface is
 * kept structurally identical (parity locked in `neutral-parity.ts`).
 *
 * NOT here: any event transport, the outbox relay (M9.3), a broker client, or a
 * consumer worker.
 */

import {
  isValidCausationId,
  isValidCorrelationId,
  isValidTraceparent,
  isValidTracestate,
} from "./trace.js";

/**
 * Canonical cross-runtime domain-event envelope — tolerant-reader shape.
 *
 * Every M9.2 field below is optional here: a legacy (pre-M9.2) envelope validates
 * unchanged, and a normalized/enriched one validates too. A NEW producer emits
 * {@link EnrichedEventEnvelope}; a legacy one is brought forward with
 * {@link upgradeLegacyEventEnvelope}.
 */
export interface EventEnvelope<T = unknown> {
  /** §C9 `event_id` — unique event identifier (UUID v4/v7) for dedup/idempotency. */
  eventId: string;
  /** §C9 `event_type` — dot-separated semantic fact, e.g. "study.session.completed". */
  type: string;
  /** §C9 `event_version` — CONTRACT version of this event type, MAJOR.MINOR.PATCH. */
  version: string;
  /** §C9 `occurred_at` — ISO-8601 UTC time the fact happened. */
  occurredAt: string;
  /**
   * LEGACY single trace/correlation identifier. Retained for the M9.2 deprecation
   * window; the legacy-upgrade rule maps it to `correlationId` when that is
   * absent. New producers set `correlationId` directly.
   */
  traceId: string;
  /** §C9 `producer` — the producing domain / context identity, e.g. "kpss-core". */
  producer: string;
  /** §C9 `payload` — bounded stable IDs + small immutable facts (§C9.1). */
  payload: T;

  // --- M9.2 additive (optional in the tolerant shape) ------------------------

  /**
   * §C9 `correlation_id` / §O10 — the root logical operation this event belongs
   * to. Minted at the root and propagated UNCHANGED. Absent on an un-upgraded
   * legacy event.
   */
  correlationId?: string;
  /**
   * §C9 `causation_id` / §O10 — the immediate causal parent (command/event/job
   * id). `null` at a genuine root or for an un-upgraded legacy event. NEVER
   * equal to this event's own `eventId`, NEVER equal to `correlationId`.
   */
  causationId?: string | null;
  /**
   * §C9 `aggregate_type` — the kind of aggregate the fact is about, promoted
   * from `domain_outbox.aggregate_type` (e.g. "study_session"). Plain identifier.
   */
  aggregateType?: string;
  /**
   * §C9 `aggregate_id` — the specific aggregate instance, promoted from
   * `domain_outbox.aggregate_id`. Ordering / partition key for an ordered
   * stream (§C10). Plain identifier only.
   */
  aggregateId?: string;
  /**
   * §C9 `aggregate_version` / §C10 `stream_sequence` (the same signal) —
   * producer-assigned monotonic per-aggregate sequence for an ORDERED stream.
   * Present ONLY when the producer has authoritative sequence data; NEVER
   * fabricated. No current KPSS-OS stream is authoritatively ordered.
   */
  aggregateVersion?: number;
  /** §C9 trace context / §O4 / §O9 — W3C `traceparent` of the producing span. */
  traceparent?: string;
  /** §O4 — opaque W3C `tracestate`, carried through UNCHANGED. */
  tracestate?: string;
}

/**
 * The shape a tolerant consumer works with after normalization: `correlationId`
 * is guaranteed (= `traceId` for a legacy event) and `causationId` is explicit
 * (`null` for a legacy event). Aggregate identity / sequence / trace context are
 * still optional — a legacy event genuinely lacks them and they are NEVER
 * fabricated; they are guaranteed only on an {@link EnrichedEventEnvelope} from a
 * new producer.
 *
 * An intersection type (not `interface extends`) so it is structurally identical
 * to the JSON-Schema-generated shape (parity locked in `neutral-parity.ts`).
 */
export type NormalizedEventEnvelope<T = unknown> = EventEnvelope<T> & {
  correlationId: string;
  causationId: string | null;
};

/**
 * The §C9 canonical envelope as emitted by a NEW producer (M9.2 target): the
 * M9.2 lineage + aggregate identity are always present. `aggregateVersion` stays
 * optional (only for a genuinely ordered stream). `causationId` is a required
 * key but may be `null` (a genuine root).
 */
export type EnrichedEventEnvelope<T = unknown> = EventEnvelope<T> & {
  correlationId: string;
  causationId: string | null;
  aggregateType: string;
  aggregateId: string;
};

export const EVENT_TYPES = {
  // Game events
  GAME_SESSION_STARTED: "game.session.started",
  GAME_SESSION_COMPLETED: "game.session.completed",
  GAME_ANSWER_RECORDED: "game.answer.recorded",
  GAME_ACHIEVEMENT_UNLOCKED: "game.achievement.unlocked",

  // Core study events
  STUDY_TOPIC_COMPLETED: "study.topic.completed",
  STUDY_SESSION_LOGGED: "study.session.logged",
  STUDY_EXAM_SUBMITTED: "study.exam.submitted",
  STUDY_WRONG_ANSWER_LOGGED: "study.wrong_answer.logged",

  // Social events
  SOCIAL_POST_CREATED: "social.post.created",
  SOCIAL_COMMENT_CREATED: "social.comment.created",
  SOCIAL_FOLLOW_ESTABLISHED: "social.follow.established",

  // AI events
  AI_JOB_COMPLETED: "ai.job.completed",
  AI_JOB_FAILED: "ai.job.failed",
} as const;

export type EventType = (typeof EVENT_TYPES)[keyof typeof EVENT_TYPES] | string;

/**
 * Producer-facing publishing contract. A NEW producer MUST hand a fully
 * {@link EnrichedEventEnvelope} — the type makes it impossible to publish a
 * legacy / tolerant envelope by accident. (Consumer-side readers stay tolerant;
 * producer and consumer intentionally have different rolling-migration rules.)
 * There is no runtime implementation yet — the relay is M9.3.
 */
export interface EventPublisher {
  publish<T>(event: EnrichedEventEnvelope<T>): Promise<void>;
  publishBatch<T>(events: EnrichedEventEnvelope<T>[]): Promise<void>;
}

const SEMVER_RE = /^\d+\.\d+\.\d+$/;

/** True iff a value is a non-empty trimmed string. */
function nonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

/** True iff a value is a non-negative safe integer. */
function nonNegativeInteger(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0;
}

/**
 * Tolerant-reader validation of an EventEnvelope. Accepts BOTH a legacy (pre-M9.2)
 * envelope and an enriched one; validates every M9.2 field that IS present, and
 * rejects a malformed one. Unknown extra fields are tolerated (§C12.1).
 */
export function validateEventEnvelope<T = unknown>(event: unknown): event is EventEnvelope<T> {
  if (typeof event !== "object" || event === null) return false;
  const e = event as Record<string, unknown>;

  if (!nonEmptyString(e.eventId)) return false;
  if (!nonEmptyString(e.type)) return false;
  if (typeof e.version !== "string" || !SEMVER_RE.test(e.version)) return false;
  if (typeof e.occurredAt !== "string" || Number.isNaN(Date.parse(e.occurredAt))) return false;
  if (!nonEmptyString(e.traceId)) return false;
  if (!nonEmptyString(e.producer)) return false;
  if (e.payload === undefined) return false;

  // M9.2 additive fields — validate only when present (tolerant reader).
  // `correlationId` uses the LEGACY-COMPATIBLE domain here (any non-empty string):
  // the legacy-upgrade rule copies a historical `traceId` verbatim, and a
  // historical `traceId` was only ever `nonEmptyString`. The STRICT LineageId
  // domain is enforced by `isEnrichedEventEnvelope` / the enriched factory.
  if ("correlationId" in e && e.correlationId !== undefined) {
    if (!nonEmptyString(e.correlationId)) return false;
  }
  if ("causationId" in e && e.causationId !== undefined) {
    if (e.causationId !== null && !isValidCausationId(e.causationId)) return false;
  }
  if ("aggregateType" in e && e.aggregateType !== undefined && !nonEmptyString(e.aggregateType)) return false;
  if ("aggregateId" in e && e.aggregateId !== undefined && !nonEmptyString(e.aggregateId)) return false;
  if ("aggregateVersion" in e && e.aggregateVersion !== undefined && !nonNegativeInteger(e.aggregateVersion)) return false;
  if ("traceparent" in e && e.traceparent !== undefined && !isValidTraceparent(e.traceparent)) return false;
  if ("tracestate" in e && e.tracestate !== undefined && !isValidTracestate(e.tracestate)) return false;

  // §O10 — a non-null causationId is the id of the IMMEDIATE causal PARENT, so it
  // can never be this event's own id (a self-caused event is never legitimate)
  // and can never equal the correlationId (correlation is not causation). A
  // legacy envelope carries no causationId and stays valid; the legacy-upgrade
  // adapter fills the absent value with `null`, not `eventId`.
  if (nonEmptyString(e.causationId)) {
    if (e.causationId === e.eventId) return false;
    if (e.causationId === e.correlationId) return false;
  }

  return true;
}

/**
 * STRICT check that an envelope is the M9.2 enriched shape a NEW producer emits:
 *   - `correlationId` present and a strict {@link isValidCorrelationId} LineageId
 *     (§O10) — NOT merely non-empty;
 *   - `causationId` present, `null` or a strict LineageId;
 *   - `aggregateType` + `aggregateId` present and non-empty;
 *   - `causationId` never equals `eventId` or `correlationId` (§O10).
 * Also runs the tolerant validation.
 */
export function isEnrichedEventEnvelope<T = unknown>(event: unknown): event is EnrichedEventEnvelope<T> {
  if (!validateEventEnvelope<T>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (!isValidCorrelationId(e.correlationId)) return false; // STRICT LineageId
  if (!("causationId" in e)) return false;
  if (e.causationId !== null && !isValidCausationId(e.causationId)) return false;
  if (!nonEmptyString(e.aggregateType)) return false;
  if (!nonEmptyString(e.aggregateId)) return false;
  if (nonEmptyString(e.causationId)) {
    if (e.causationId === e.eventId) return false; // a self-caused event is never legitimate (§O10)
    if (e.causationId === e.correlationId) return false; // correlation != causation (§O10)
  }
  return true;
}

/**
 * Lineage a caller may hand the envelope factory. Structurally satisfied by the
 * BFF `RequestLineage` (`src/lib/observability/request-lineage.ts`); this package
 * does not depend on that module.
 */
export interface EventEnvelopeLineage {
  correlationId: string;
  causationId: string | null;
  traceId?: string;
  traceparent?: string;
  tracestate?: string | null;
}

/**
 * Factory for a valid TOLERANT {@link EventEnvelope} — for the compatibility
 * window and tests. It applies the M9.2 legacy-upgrade rule (unspecified
 * `correlationId` <- resolved lineage <- `traceId`; unspecified `causationId` <-
 * `null`) so its output may be a legacy-compatible-but-not-strict-enriched
 * envelope. Aggregate identity / sequence / trace context are set ONLY when the
 * caller supplies them — never fabricated.
 *
 * **A NEW producer MUST use {@link createEnrichedEventEnvelope} instead** — this
 * factory is not strict-producer enforcement.
 */
export function createEventEnvelope<T>(params: {
  eventId: string;
  type: EventType;
  version?: string;
  occurredAt?: string;
  traceId: string;
  producer: string;
  payload: T;
  correlationId?: string;
  causationId?: string | null;
  aggregateType?: string;
  aggregateId?: string;
  aggregateVersion?: number;
  traceparent?: string;
  tracestate?: string;
  lineage?: EventEnvelopeLineage;
}): EventEnvelope<T> {
  const { lineage } = params;
  const traceId = params.traceId;
  const version = params.version ?? "1.0.0";
  const occurredAt = params.occurredAt ?? new Date().toISOString();

  const correlationId = params.correlationId ?? lineage?.correlationId ?? traceId;
  const causationId =
    params.causationId !== undefined ? params.causationId : (lineage?.causationId ?? null);
  const traceparent = params.traceparent ?? lineage?.traceparent;
  const tracestate = params.tracestate ?? lineage?.tracestate ?? undefined;

  const env: EventEnvelope<T> = {
    eventId: params.eventId,
    type: params.type,
    version,
    occurredAt,
    traceId,
    producer: params.producer,
    payload: params.payload,
    correlationId,
    causationId,
  };
  if (params.aggregateType !== undefined) env.aggregateType = params.aggregateType;
  if (params.aggregateId !== undefined) env.aggregateId = params.aggregateId;
  if (params.aggregateVersion !== undefined) env.aggregateVersion = params.aggregateVersion;
  if (traceparent !== undefined) env.traceparent = traceparent;
  if (tracestate !== undefined && tracestate !== null) env.tracestate = tracestate;

  if (!validateEventEnvelope(env)) {
    throw new Error(`createEventEnvelope produced an invalid envelope for "${params.type}"`);
  }
  return env;
}

/**
 * STRICT factory for the M9.2 canonical shape a NEW producer emits
 * ({@link EnrichedEventEnvelope}). `aggregateType` + `aggregateId` are mandatory
 * parameters; `correlationId` must resolve (from `correlationId` or
 * `lineage.correlationId` — there is NO `traceId` fallback here) to a strict
 * {@link isValidCorrelationId} LineageId; `causationId` must be an explicit valid
 * LineageId or `null`. Throws — never fabricates aggregate identity, never mints
 * lineage, never emits an invalid `traceparent` / `aggregateVersion`. The result
 * is asserted with {@link isEnrichedEventEnvelope} before return.
 */
export function createEnrichedEventEnvelope<T>(params: {
  eventId: string;
  type: EventType;
  version?: string;
  occurredAt?: string;
  traceId: string;
  producer: string;
  payload: T;
  aggregateType: string;
  aggregateId: string;
  correlationId?: string;
  causationId?: string | null;
  aggregateVersion?: number;
  traceparent?: string;
  tracestate?: string;
  lineage?: EventEnvelopeLineage;
}): EnrichedEventEnvelope<T> {
  const { lineage } = params;
  const correlationId = params.correlationId ?? lineage?.correlationId;
  if (correlationId === undefined || !isValidCorrelationId(correlationId)) {
    throw new Error(`createEnrichedEventEnvelope: correlationId must be a strict LineageId for "${params.type}"`);
  }
  const causationId =
    params.causationId !== undefined ? params.causationId : (lineage?.causationId ?? null);
  if (causationId !== null && !isValidCausationId(causationId)) {
    throw new Error(`createEnrichedEventEnvelope: causationId must be a strict LineageId or null for "${params.type}"`);
  }
  if (!nonEmptyString(params.aggregateType)) throw new Error("createEnrichedEventEnvelope: aggregateType is required");
  if (!nonEmptyString(params.aggregateId)) throw new Error("createEnrichedEventEnvelope: aggregateId is required");
  if (params.aggregateVersion !== undefined && !nonNegativeInteger(params.aggregateVersion)) {
    throw new Error("createEnrichedEventEnvelope: aggregateVersion must be a non-negative integer");
  }
  const traceparent = params.traceparent ?? lineage?.traceparent;
  if (traceparent !== undefined && !isValidTraceparent(traceparent)) {
    throw new Error("createEnrichedEventEnvelope: traceparent is not a valid W3C value");
  }
  const tracestate = params.tracestate ?? lineage?.tracestate ?? undefined;
  if (tracestate !== undefined && tracestate !== null && !isValidTracestate(tracestate)) {
    throw new Error("createEnrichedEventEnvelope: tracestate is not a valid opaque W3C value");
  }

  const env: EventEnvelope<T> = {
    eventId: params.eventId,
    type: params.type,
    version: params.version ?? "1.0.0",
    occurredAt: params.occurredAt ?? new Date().toISOString(),
    traceId: params.traceId,
    producer: params.producer,
    payload: params.payload,
    correlationId,
    causationId,
    aggregateType: params.aggregateType,
    aggregateId: params.aggregateId,
  };
  if (params.aggregateVersion !== undefined) env.aggregateVersion = params.aggregateVersion;
  if (traceparent !== undefined) env.traceparent = traceparent;
  if (tracestate !== undefined && tracestate !== null) env.tracestate = tracestate;

  if (!isEnrichedEventEnvelope<T>(env)) {
    throw new Error(`createEnrichedEventEnvelope produced a non-enriched envelope for "${params.type}"`);
  }
  return env;
}

/**
 * M9.2 legacy-upgrade adapter. Brings a legacy / partially-enriched envelope
 * forward into the {@link NormalizedEventEnvelope} consumption shape:
 *
 *   - `correlationId` = existing `correlationId` ?? `traceId` — copied
 *     CHARACTER-FOR-CHARACTER (a historical `traceId` such as
 *     `"legacy:trace:123"` or `"trace value"` is preserved exactly, never
 *     sanitized / truncated / hashed / normalized).
 *   - `causationId`   = existing `causationId` ?? `null`
 *   - every other field is passed through UNCHANGED; missing aggregate /
 *     sequence / trace context is left absent (NEVER fabricated).
 *
 * The output is the TOLERANT {@link NormalizedEventEnvelope} — `correlationId`
 * may be a legacy-compatible value (not necessarily a strict LineageId), which
 * is why it is NOT an {@link EnrichedEventEnvelope}.
 *
 * Pure + deterministic: does not mutate the input, mints no IDs, sets no
 * timestamps. Throws on an input that is not a valid EventEnvelope, and asserts
 * its own tolerant-valid output.
 */
export function upgradeLegacyEventEnvelope<T = unknown>(input: EventEnvelope<T>): NormalizedEventEnvelope<T> {
  if (!validateEventEnvelope<T>(input)) {
    throw new Error("upgradeLegacyEventEnvelope: input is not a valid EventEnvelope");
  }
  const correlationId = nonEmptyString(input.correlationId) ? input.correlationId : input.traceId;
  const causationId =
    input.causationId === undefined ? null : input.causationId;

  const out: NormalizedEventEnvelope<T> = {
    eventId: input.eventId,
    type: input.type,
    version: input.version,
    occurredAt: input.occurredAt,
    traceId: input.traceId,
    producer: input.producer,
    payload: input.payload,
    correlationId,
    causationId,
  };
  if (input.aggregateType !== undefined) out.aggregateType = input.aggregateType;
  if (input.aggregateId !== undefined) out.aggregateId = input.aggregateId;
  if (input.aggregateVersion !== undefined) out.aggregateVersion = input.aggregateVersion;
  if (input.traceparent !== undefined) out.traceparent = input.traceparent;
  if (input.tracestate !== undefined) out.tracestate = input.tracestate;

  if (!validateEventEnvelope<T>(out)) {
    throw new Error("upgradeLegacyEventEnvelope: normalized output failed tolerant validation");
  }
  return out;
}
