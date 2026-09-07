/**
 * @fileoverview Transport-neutral write context for the M9.3 Progress outbox
 * pilot (MIGRATION_ROADMAP §M9.3).
 *
 * The repository transaction MUST NOT see `HttpServer`, a raw `RequestContext`,
 * or HTTP headers. The route computes this small bag from the already-parsed
 * `ctx.lineage` (`InboundLineage`, computed once at ingress in
 * `packages/service-core/src/http-server.ts`) and hands only this through.
 */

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
