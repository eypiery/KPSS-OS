/**
 * @fileoverview Transport-neutral write context for the M9.3 Progress outbox
 * pilot (MIGRATION_ROADMAP §M9.3).
 *
 * The repository transaction MUST NOT see `HttpServer`, a raw `RequestContext`,
 * or HTTP headers. The route computes this small bag from the already-parsed
 * `ctx.lineage` (`InboundLineage`, computed once at ingress in
 * `packages/service-core/src/http-server.ts`) and hands only this through.
 *
 * A non-HTTP / system / scheduled caller establishes a genuine NEW root
 * operation with {@link createRootStudySessionEventContext} — the persistence
 * adapter NEVER infers lineage from a business aggregate id (audit gap R3).
 */

import { randomUUID } from "node:crypto";

/**
 * The lineage a study-session mutation carries into its outbox event. Every
 * value is already sanitized at ingress — malformed inbound values were dropped
 * there, never forwarded.
 */
export interface StudySessionEventContext {
  /**
   * The root logical operation this mutation belongs to (§C9 correlation_id /
   * §O10). Established at ingress (falls back to the minted request id when the
   * caller sent none). Propagated UNCHANGED — a second root is NEVER minted
   * here or in the relay.
   */
  correlationId: string;
  /**
   * The immediate causal parent EVENT id (§C9 causation_id), or `null`. `null`
   * for a direct user-initiated create (an HTTP request is not a causal event).
   * Never the request id, never fabricated.
   */
  causationId: string | null;
  /** W3C `traceparent` of the producing span, or `null` when absent / malformed. */
  traceparent: string | null;
  /** Opaque W3C `tracestate`, carried through UNCHANGED, or `null`. */
  tracestate: string | null;
}

/**
 * Establish a genuine NEW root logical operation for a direct / system /
 * scheduled study-session create that has NO inbound request lineage
 * (audit gap R3).
 *
 *  - `correlationId` is ONE freshly minted `LineageId` (a UUID satisfies the
 *    strict `[A-Za-z0-9_-]{1,64}` domain) — NEVER a business aggregate id,
 *    NEVER a request id;
 *  - `causationId` is `null` (a genuine root);
 *  - trace context is absent (never fabricated).
 *
 * The HTTP route does NOT use this — it threads the ingress `ctx.lineage`
 * unchanged. This is only for callers that legitimately originate a root
 * operation outside an HTTP request. Prefer having the caller mint this at the
 * true operation boundary and pass it in, rather than relying on the
 * persistence adapter's default.
 */
export function createRootStudySessionEventContext(): StudySessionEventContext {
  return { correlationId: randomUUID(), causationId: null, traceparent: null, tracestate: null };
}
