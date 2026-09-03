/**
 * @fileoverview Synchronous request lineage for the Node BFF -> edge-client path.
 *
 * Wave 0 / W0-C2 — the synchronous seam for `correlation_id`, `causation_id` and
 * W3C Trace Context, layered on top of the existing `x-request-id` propagation
 * without changing it.
 *
 * Canonical semantics (PLATFORM_ARCHITECTURE §O8–§O11, MIGRATION_ROADMAP §M9.2):
 *
 *   - correlation_id : minted at the ROOT of one operation and propagated
 *                      UNCHANGED to every descendant. If a caller already
 *                      supplies a valid one, we keep it (unless policy forks it).
 *   - causation_id   : the IMMEDIATE causal parent of a step. At an inbound
 *                      request it is whatever caused *this* request (or null at a
 *                      true root). On an outbound hop it is *this* operation's
 *                      identity — we are the immediate cause of the downstream call.
 *   - traceparent    : W3C Trace Context. The inbound trace-id is inherited; this
 *                      operation gets its own span id, so the downstream sees us
 *                      as the parent span. No giant cross-workflow trace here —
 *                      Wave 0 is synchronous propagation only.
 *
 * Deliberately NOT here: EventEnvelope enrichment / `aggregate_version` /
 * cross-runtime neutral IDL — those are Wave 1.
 */

import {
  HEADER_CAUSATION_ID,
  HEADER_CORRELATION_ID,
  HEADER_REQUEST_ID,
  HEADER_TRACEPARENT,
  HEADER_TRACESTATE,
  formatTraceparent,
  parseTraceparent,
  sanitizeCausationId,
  sanitizeCorrelationId,
  sanitizeRequestId,
  sanitizeTracestate,
} from "@kpss/contracts";

/** The resolved lineage for one BFF operation. */
export interface RequestLineage {
  /** Stable root-operation lineage ID — propagated UNCHANGED to descendants. */
  correlationId: string;
  /** Immediate causal parent of THIS operation, or null at a genuine root. */
  causationId: string | null;
  /** This operation's own request identity (x-request-id compatible). */
  requestId: string;
  /** W3C trace id (32 hex) — inherited from an inbound trace or freshly minted. */
  traceId: string;
  /** This operation's span id (16 hex). */
  spanId: string;
  /** Ready-to-send W3C `traceparent` representing THIS span. */
  traceparent: string;
  /** Opaque W3C `tracestate`, carried through unchanged; null when absent. */
  tracestate: string | null;
}

/** Anything a Next.js / Node request hands us for inbound headers. */
export interface HeaderReader {
  get(name: string): string | null;
}
export type InboundHeaders =
  | HeaderReader
  | Record<string, string | string[] | null | undefined>
  | null
  | undefined;

function readHeader(source: InboundHeaders, name: string): string | null {
  if (!source) return null;
  if (typeof (source as HeaderReader).get === "function") {
    return (source as HeaderReader).get(name);
  }
  const record = source as Record<string, string | string[] | null | undefined>;
  const raw = record[name] ?? record[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0] ?? null;
  return raw ?? null;
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}

/** A fresh W3C trace id (16 random bytes / 32 hex). */
export function generateTraceId(): string {
  return randomHex(16);
}

/** A fresh W3C span id (8 random bytes / 16 hex). */
export function generateSpanId(): string {
  return randomHex(8);
}

export interface DeriveLineageOptions {
  /**
   * For a non-HTTP root (cron occurrence, webhook delivery, system workflow):
   * the stable id of the thing that triggered this operation. Becomes the
   * `causationId` when no inbound `x-causation-id` is present.
   */
  rootCauseId?: string | null;
  /**
   * Policy override: mint a fresh correlation identity even if the inbound
   * request carries a valid one (e.g. an untrusted public edge where inbound
   * lineage must not be honoured). Default false — valid inbound lineage is
   * propagated, not silently replaced.
   */
  forkCorrelation?: boolean;
}

/**
 * Derives the lineage for an inbound BFF operation from its request headers.
 * Safe with `undefined` (a synthetic root — cron, tests, system tasks).
 */
export function deriveRequestLineage(
  inbound?: InboundHeaders,
  options: DeriveLineageOptions = {},
): RequestLineage {
  const inboundCorrelation = options.forkCorrelation
    ? null
    : sanitizeCorrelationId(readHeader(inbound, HEADER_CORRELATION_ID));
  const inboundCausation = sanitizeCausationId(readHeader(inbound, HEADER_CAUSATION_ID));
  const inboundRequestId = sanitizeRequestId(readHeader(inbound, HEADER_REQUEST_ID));
  const inboundTraceparent = parseTraceparent(readHeader(inbound, HEADER_TRACEPARENT));
  const inboundTracestate = sanitizeTracestate(readHeader(inbound, HEADER_TRACESTATE));

  const correlationId = inboundCorrelation ?? crypto.randomUUID();

  // causation of THIS operation: an explicit inbound causation wins; otherwise a
  // declared non-HTTP trigger id; otherwise this is a genuine root (null).
  const causationId =
    inboundCausation ??
    (options.rootCauseId ? sanitizeCausationId(options.rootCauseId) : null);

  const requestId = inboundRequestId ?? crypto.randomUUID();

  const traceId = inboundTraceparent?.traceId ?? generateTraceId();
  const flags = inboundTraceparent?.flags ?? "01";
  const spanId = generateSpanId();
  const traceparent = formatTraceparent({ version: "00", traceId, parentId: spanId, flags });

  return {
    correlationId,
    causationId,
    requestId,
    traceId,
    spanId,
    traceparent,
    tracestate: inboundTracestate,
  };
}

export interface OutboundLineageOptions {
  /**
   * Mint a fresh per-hop `x-request-id` for the downstream call. Default true —
   * this preserves the existing edge-client behaviour where every hop carries
   * its own request id. Set false to forward this operation's request id.
   */
  freshRequestId?: boolean;
}

/**
 * Turns a lineage into the headers for a downstream synchronous call
 * (BFF -> edge-client -> service).
 *
 *   - `x-correlation-id` : propagated UNCHANGED.
 *   - `x-causation-id`   : this operation's `requestId` — we are the immediate
 *                          cause of the downstream step.
 *   - `traceparent`      : this operation's span — the downstream sees us as parent.
 *   - `tracestate`       : passed through opaquely when present.
 *   - `x-request-id`     : a fresh per-hop id by default (unchanged behaviour).
 *
 * Never emits auth headers, cookies, or business identifiers — redaction and the
 * §O11 no-business-ID-in-labels rule are upheld by omission.
 */
export function lineageToHeaders(
  lineage: RequestLineage,
  options: OutboundLineageOptions = {},
): Record<string, string> {
  const freshRequestId = options.freshRequestId ?? true;

  const headers: Record<string, string> = {
    [HEADER_CORRELATION_ID]: lineage.correlationId,
    [HEADER_CAUSATION_ID]: lineage.requestId,
    [HEADER_TRACEPARENT]: lineage.traceparent,
    [HEADER_REQUEST_ID]: freshRequestId ? crypto.randomUUID() : lineage.requestId,
  };
  if (lineage.tracestate) {
    headers[HEADER_TRACESTATE] = lineage.tracestate;
  }
  return headers;
}

/**
 * Derives a lineage for a causally-linked sub-operation of `parent` (e.g. a
 * fan-out step or an emitted command). The root `correlationId` is preserved;
 * `causationId` becomes the id of whatever directly caused the sub-operation.
 */
export function deriveChildLineage(parent: RequestLineage, causeId: string): RequestLineage {
  const spanId = generateSpanId();
  return {
    correlationId: parent.correlationId,
    causationId: sanitizeCausationId(causeId) ?? parent.requestId,
    requestId: crypto.randomUUID(),
    traceId: parent.traceId,
    spanId,
    traceparent: formatTraceparent({
      version: "00",
      traceId: parent.traceId,
      parentId: spanId,
      flags: "01",
    }),
    tracestate: parent.tracestate,
  };
}

/**
 * What an edge client accepts for request correlation. A bare string keeps the
 * legacy `requestId`-only call sites working unchanged.
 */
export type EdgeCallContext = { requestId?: string; lineage?: RequestLineage };
export type RequestCorrelationInput = string | EdgeCallContext | undefined | null;

/**
 * Resolves the correlation headers an edge client should attach, from either a
 * legacy request-id string or an {@link EdgeCallContext} carrying full lineage.
 */
export function correlationHeadersFor(input: RequestCorrelationInput): Record<string, string> {
  if (!input) return {};
  if (typeof input === "string") {
    return { [HEADER_REQUEST_ID]: input };
  }
  const headers: Record<string, string> = {};
  if (input.lineage) {
    Object.assign(headers, lineageToHeaders(input.lineage));
  }
  if (input.requestId) {
    headers[HEADER_REQUEST_ID] = input.requestId;
  }
  return headers;
}
