/**
 * @fileoverview W4-D — the shared vocabulary of the Read API's OUTBOUND source clients.
 *
 * Deliberately owner-agnostic: nothing here names a source owner, a contract or a business concept. An owner-specific
 * client (under `src/sources/`) turns the transport-level facts below into ITS OWN typed semantic result; the transport
 * never decides what a status code means for the business.
 */

/**
 * Why a call produced no usable HTTP answer after the configured attempts:
 *  - `network`      the connection failed / was reset / refused before a usable answer arrived;
 *  - `timeout`      the configured per-attempt deadline elapsed;
 *  - `server_error` the owner answered with a transient 5xx on every attempt.
 */
export type SourceTransportFailureReason = "network" | "timeout" | "server_error";

/**
 * The 5xx statuses that signal a TRANSIENT owner condition and are therefore worth a bounded retry. Every other status
 * (any 2xx / 3xx / 4xx, and the non-transient 5xx such as 501) is a definitive answer: retrying it cannot change it.
 */
const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([500, 502, 503, 504]);

export function isRetryableStatus(status: number): boolean {
  return RETRYABLE_STATUSES.has(status);
}

/**
 * A programming / configuration error of the CALLER of a source client (an option that can never be valid), as opposed
 * to an owner outcome. Owner outcomes are returned as typed results and never thrown. The message never carries a
 * credential or a request value.
 */
export class SourceClientUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SourceClientUsageError";
  }
}
