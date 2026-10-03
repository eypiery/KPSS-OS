/**
 * @fileoverview The declarative binding of ONE ordered event source to the substrate
 * (W4-B): which backbone events it subscribes to, how its stream and owner are read
 * from a (producer-validated) envelope, and how its streams are baselined.
 *
 * ORDERED STREAMS ONLY. A binding can only be defined for a source whose events carry a
 * PRODUCER-OWNED monotonic sequence (`aggregateVersion`). Anything else is refused with
 * {@link UnsupportedOrderingModelError}: a source without its own canonical idempotency
 * strategy must not be silently treated as supported.
 *
 * This module defines NO real binding — there is no Progress / Learning / Planner source
 * here. Real bindings are later, separately authorized slices.
 */

import { isEnrichedEventEnvelope } from "@kpss/contracts";
import { UnsupportedOrderingModelError } from "./errors.js";
import {
  BOOTSTRAP_MODES,
  assertSourceName,
  isProducerSequence,
  isUuid,
  type BootstrapMode,
  type OrderedStreamEvent,
} from "./model.js";
import { InvalidProjectionInputError } from "./errors.js";

export interface EventSubscription {
  /** The exact semantic event type (e.g. a source's `<domain>.<aggregate>.<fact>`). */
  readonly eventType: string;
  /** The contract MAJOR this binding understands (envelope `version` must start with `<major>.`). */
  readonly contractMajor: number;
}

export interface OrderedSourceBindingSpec {
  readonly sourceName: string;
  /** MUST be `"PRODUCER_SEQUENCE"` — the only ordering model the foundation supports. */
  readonly orderingModel: string;
  readonly subscription: EventSubscription;
  readonly bootstrapMode: BootstrapMode;
  /** The stream's TRUSTED owner, read only from producer-validated fields; `null` for a non-user stream. */
  readonly userIdOf: (envelope: Record<string, unknown>) => string | null;
  /** The ordered stream identity. Defaults to the envelope's `aggregateId`. */
  readonly streamOf?: (envelope: Record<string, unknown>) => string | null;
}

export interface OrderedSourceBinding {
  readonly sourceName: string;
  readonly orderingModel: "PRODUCER_SEQUENCE";
  readonly subscription: EventSubscription;
  readonly bootstrapMode: BootstrapMode;
  readonly userIdOf: (envelope: Record<string, unknown>) => string | null;
  readonly streamOf: (envelope: Record<string, unknown>) => string | null;
}

export function defineOrderedSourceBinding(spec: OrderedSourceBindingSpec): OrderedSourceBinding {
  if (spec.orderingModel !== "PRODUCER_SEQUENCE") throw new UnsupportedOrderingModelError();
  assertSourceName(spec.sourceName);
  if (!BOOTSTRAP_MODES.includes(spec.bootstrapMode)) throw new InvalidProjectionInputError("unknown bootstrap mode");
  if (!spec.subscription || typeof spec.subscription.eventType !== "string" || spec.subscription.eventType.length === 0) {
    throw new InvalidProjectionInputError("a binding requires an explicit event type subscription");
  }
  if (!Number.isSafeInteger(spec.subscription.contractMajor) || spec.subscription.contractMajor < 0) {
    throw new InvalidProjectionInputError("a binding requires an explicit contract major");
  }
  if (typeof spec.userIdOf !== "function") throw new InvalidProjectionInputError("a binding requires an explicit userIdOf");
  return {
    sourceName: spec.sourceName,
    orderingModel: "PRODUCER_SEQUENCE",
    subscription: { eventType: spec.subscription.eventType, contractMajor: spec.subscription.contractMajor },
    bootstrapMode: spec.bootstrapMode,
    userIdOf: spec.userIdOf,
    streamOf: spec.streamOf ?? ((e) => (typeof e.aggregateId === "string" ? e.aggregateId : null)),
  };
}

/** A backbone message as the reader hands it over. */
export interface TransportMessage {
  readonly eventId: string;
  readonly eventType: string;
  readonly contractVersion: string;
  readonly envelope: unknown;
}

export type ExtractionResult =
  | { kind: "ORDERED"; event: OrderedStreamEvent }
  /** The envelope cannot yield a trustworthy stream / owner — quarantine by event id, block nothing. */
  | { kind: "UNROUTABLE"; errorCode: string; reason: string }
  /** A valid event that carries no producer sequence — not supported by the ordered-stream foundation. */
  | { kind: "UNSUPPORTED_ORDERING_MODEL"; reason: string };

function majorOf(version: unknown): number | null {
  if (typeof version !== "string") return null;
  const m = /^(\d+)\./.exec(version);
  return m ? Number(m[1]) : null;
}

function parseEnvelope(raw: unknown): unknown {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

/**
 * Turn a transported message into an ordered event — or refuse it. Nothing here consults
 * retrieval order, arrival order or timestamps: the stream and the sequence come from the
 * producer's own fields.
 */
export function extractOrderedEvent(binding: OrderedSourceBinding, message: TransportMessage): ExtractionResult {
  const envelope = parseEnvelope(message.envelope);
  if (!isEnrichedEventEnvelope(envelope)) {
    return { kind: "UNROUTABLE", errorCode: "INVALID_ENVELOPE", reason: "the envelope is not a valid enriched event envelope" };
  }
  const e = envelope as unknown as Record<string, unknown>;
  if (
    e.type !== binding.subscription.eventType ||
    message.eventType !== binding.subscription.eventType ||
    majorOf(e.version) !== binding.subscription.contractMajor ||
    majorOf(message.contractVersion) !== binding.subscription.contractMajor
  ) {
    return { kind: "UNROUTABLE", errorCode: "SUBSCRIPTION_MISMATCH", reason: "the event does not match the binding's subscription" };
  }
  if (e.eventId !== message.eventId || !isUuid(message.eventId)) {
    return { kind: "UNROUTABLE", errorCode: "ENVELOPE_ID_MISMATCH", reason: "the envelope id does not match the transport id" };
  }
  if (!isProducerSequence(e.aggregateVersion)) {
    return {
      kind: "UNSUPPORTED_ORDERING_MODEL",
      reason: "the event carries no producer-owned sequence (aggregateVersion); unordered sources are not supported",
    };
  }

  let stream: string | null;
  let userId: string | null;
  try {
    stream = binding.streamOf(e);
    userId = binding.userIdOf(e);
  } catch {
    return { kind: "UNROUTABLE", errorCode: "UNTRUSTED_STREAM_IDENTITY", reason: "the stream / owner could not be read from the envelope" };
  }
  if (typeof stream !== "string" || stream.length < 1 || stream.length > 128) {
    return { kind: "UNROUTABLE", errorCode: "UNTRUSTED_STREAM_IDENTITY", reason: "the envelope yields no usable source stream" };
  }
  if (userId !== null && !isUuid(userId)) {
    return { kind: "UNROUTABLE", errorCode: "UNTRUSTED_STREAM_IDENTITY", reason: "the envelope yields no trustworthy owner" };
  }
  return {
    kind: "ORDERED",
    event: {
      eventId: message.eventId,
      sourceName: binding.sourceName,
      sourceStream: stream,
      userId: userId === null ? null : userId.toLowerCase(),
      sequence: e.aggregateVersion,
      occurredAt: typeof e.occurredAt === "string" ? e.occurredAt : null,
      envelope,
    },
  };
}
