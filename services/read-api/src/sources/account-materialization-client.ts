/**
 * @fileoverview W4-H — the Read API's client of the Account owner's MATERIALIZATION-ELIGIBILITY query
 * (`account.getMaterializationEligibility` v1, MIGRATION_ROADMAP §M14 / §M40.1; PLATFORM_ARCHITECTURE §R10).
 *
 *   userId  →  whether the owner states the learner's projection may be materialized
 *
 * The owner is the SOLE authority for that statement. This client only asks, validates what it is told, and classifies
 * the outcome into one of six DISTINCT, never-merged semantic results. It:
 *
 *  - calls ONLY the accepted owner route (`GET /v1/internal/account-lifecycle/materialization-eligibility?userId=`),
 *    exactly once per attempt, through the shared helper — it has no transport of its own;
 *  - derives, defaults, caches or stores NOTHING: eligibility exists only in the owner's answer and in the returned value
 *    (stateless: no map, no module state, no L4 access, no timer). Two calls are two owner requests;
 *  - trusts nothing it was not strictly told: a 200 is ELIGIBLE only if the body is the contract's response and echoes
 *    the requested learner — otherwise the answer is unusable and is NOT repaired;
 *  - treats "not eligible" / "not established" as such ONLY when the owner says so in its own typed vocabulary (the
 *    exact status + category + code triple). A bare 404 / 409 (wrong base URL, absent route) is a capability or
 *    configuration failure, never a statement about the learner. "Not established" and "unavailable" are never eligible.
 *
 * Outcomes are RETURNED, not thrown. Only a caller bug (a `userId` that is not a UUID) throws.
 */

import {
  isGetMaterializationEligibilityRequest,
  isGetMaterializationEligibilityResponse,
  materializationEligibilityFailureOf,
} from "@kpss/contracts";

import { createSourceHttpClient, type SourceBody, type SourceTraceContext } from "./http-source-client.js";
import { SourceClientUsageError, type SourceTransportFailureReason } from "./source-errors.js";

/** The ONE place the owner route is spelled. */
export const ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH = "/v1/internal/account-lifecycle/materialization-eligibility" as const;

/** Why an owner answer was unusable. None of these ever carries the raw body, URL or credential. */
export type MaterializationInvalidReason =
  | "malformed_body" // empty, not JSON, not UTF-8 or over the byte cap
  | "invalid_payload" // JSON, but not the contract's success response (shape, UUID, eligible !== true)
  | "user_echo_mismatch" // a valid response about a DIFFERENT learner
  | "untyped_not_found" // a 404 without the owner's typed code + category
  | "untyped_conflict" // a 409 without the owner's typed code + category
  | "unexpected_status"; // any other status (3xx, other 4xx, non-transient 5xx)

export type MaterializationEligibilityResolution =
  /** The owner stated the learner is eligible (200 echoing the requested learner). */
  | { readonly outcome: "ELIGIBLE"; readonly userId: string }
  /** The owner stated the learner is NOT eligible (typed 409). Terminal. */
  | { readonly outcome: "NOT_ELIGIBLE" }
  /** The owner has no eligibility statement for the learner (typed 404). Terminal; never eligible. */
  | { readonly outcome: "NOT_ESTABLISHED" }
  /** The owner refused this workload (401 / 403): a credential / allowlist configuration problem. Not retried. */
  | { readonly outcome: "AUTH_CONFIG_FAILURE"; readonly status: 401 | 403 }
  /** The answer cannot be trusted or does not mean what the contract says. Not retried, not repaired. */
  | { readonly outcome: "INVALID_RESPONSE"; readonly reason: MaterializationInvalidReason }
  /** No usable answer after every configured attempt (transient). */
  | { readonly outcome: "UNAVAILABLE"; readonly reason: SourceTransportFailureReason; readonly attempts: number };

/** The bounded, low-cardinality label of an outcome — the ONLY dimension an observer receives. */
export type MaterializationOutcomeLabel = "eligible" | "not_eligible" | "not_established" | "auth" | "invalid_response" | "unavailable";

/** What an observer hears about a finished resolution. The learner id, the query string and the credential are NOT part of it. */
export interface MaterializationEligibilityObservation {
  readonly owner: "account";
  readonly operation: "materialization_eligibility_resolution";
  readonly outcome: MaterializationOutcomeLabel;
  readonly attempts: number;
}

export interface MaterializationEligibilityClientOptions {
  readonly baseUrl: string;
  /** The platform destination's pair credential (the same destination and credential as the other platform owner client). */
  readonly credential: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
  readonly delay?: (retry: number) => Promise<void>;
  /** Optional, fire-and-forget; an observer that throws never changes the outcome. */
  readonly observer?: (observation: MaterializationEligibilityObservation) => void;
}

export interface MaterializationEligibilityClient {
  resolveMaterializationEligibility(userId: string, trace?: SourceTraceContext): Promise<MaterializationEligibilityResolution>;
}

const LABELS: Record<MaterializationEligibilityResolution["outcome"], MaterializationOutcomeLabel> = {
  ELIGIBLE: "eligible",
  NOT_ELIGIBLE: "not_eligible",
  NOT_ESTABLISHED: "not_established",
  AUTH_CONFIG_FAILURE: "auth",
  INVALID_RESPONSE: "invalid_response",
  UNAVAILABLE: "unavailable",
};

function invalid(reason: MaterializationInvalidReason): MaterializationEligibilityResolution {
  return { outcome: "INVALID_RESPONSE", reason };
}

function classifyOwnerAnswer(status: number, body: SourceBody, requestedUserId: string): MaterializationEligibilityResolution {
  if (status === 200) {
    if (body.state !== "json") return invalid("malformed_body");
    if (!isGetMaterializationEligibilityResponse(body.value)) return invalid("invalid_payload");
    if (body.value.userId.toLowerCase() !== requestedUserId) return invalid("user_echo_mismatch");
    return { outcome: "ELIGIBLE", userId: requestedUserId };
  }
  if (status === 401 || status === 403) return { outcome: "AUTH_CONFIG_FAILURE", status };

  const failure = body.state === "json" ? materializationEligibilityFailureOf(body.value) : null;
  if (status === 404) {
    return failure === "MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED" ? { outcome: "NOT_ESTABLISHED" } : invalid("untyped_not_found");
  }
  if (status === 409) {
    return failure === "MATERIALIZATION_NOT_ELIGIBLE" ? { outcome: "NOT_ELIGIBLE" } : invalid("untyped_conflict");
  }
  return invalid("unexpected_status");
}

export function createMaterializationEligibilityClient(options: MaterializationEligibilityClientOptions): MaterializationEligibilityClient {
  const http = createSourceHttpClient({
    baseUrl: options.baseUrl,
    credential: options.credential,
    timeoutMs: options.timeoutMs,
    maxAttempts: options.maxAttempts,
    delay: options.delay,
  });

  function observe(outcome: MaterializationEligibilityResolution["outcome"], attempts: number): void {
    if (!options.observer) return;
    try {
      options.observer({ owner: "account", operation: "materialization_eligibility_resolution", outcome: LABELS[outcome], attempts });
    } catch {
      // an observer must never change what the caller learns
    }
  }

  return {
    async resolveMaterializationEligibility(userId: string, trace?: SourceTraceContext): Promise<MaterializationEligibilityResolution> {
      if (!isGetMaterializationEligibilityRequest({ userId })) {
        throw new SourceClientUsageError("resolveMaterializationEligibility requires the learner id as a UUID.");
      }
      const requestedUserId = userId.toLowerCase();
      const result = await http.getJson({ path: ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH, query: { userId: requestedUserId }, trace });
      const resolution: MaterializationEligibilityResolution =
        result.kind === "failed"
          ? { outcome: "UNAVAILABLE", reason: result.reason, attempts: result.attempts }
          : classifyOwnerAnswer(result.status, result.body, requestedUserId);
      observe(resolution.outcome, result.attempts);
      return resolution;
    },
  };
}
