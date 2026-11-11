/**
 * @fileoverview Transport-neutral write context for the W4-N Analytics outbox
 * (mirrors the Exams / Planner / Progress `event-write-context.ts`).
 *
 * The repository transaction MUST NOT see `HttpServer`, a raw `RequestContext`,
 * or HTTP headers. The route computes this small bag from the already-parsed
 * `ctx.lineage` (`InboundLineage`, computed once at ingress in
 * `packages/service-core/src/http-server.ts`) and hands only this through.
 *
 * A non-HTTP / system / scheduled caller establishes a genuine NEW root
 * operation with {@link createRootAnalyticsEventContext} — the persistence adapter
 * NEVER infers lineage from a business aggregate id.
 */

import { randomUUID } from "node:crypto";

/**
 * The lineage an insights write carries into its `insight.changed` events.
 * Every value is already sanitized at ingress.
 */
export interface AnalyticsEventContext {
  /** The root logical operation (§C9 correlation_id). Propagated UNCHANGED — never re-minted here or in the relay. */
  correlationId: string;
  /** The immediate causal parent EVENT id (§C9 causation_id), or `null` (an HTTP request is not a causal event). */
  causationId: string | null;
  /** W3C `traceparent` of the producing span, or `null` when absent / malformed. */
  traceparent: string | null;
  /** Opaque W3C `tracestate`, carried through UNCHANGED, or `null`. */
  tracestate: string | null;
}

/**
 * Establish a genuine NEW root logical operation for an insights write that has NO
 * inbound request lineage: ONE freshly minted correlation id (never a business
 * aggregate id, never a request id), `causationId` null, no trace context.
 */
export function createRootAnalyticsEventContext(): AnalyticsEventContext {
  return { correlationId: randomUUID(), causationId: null, traceparent: null, tracestate: null };
}
