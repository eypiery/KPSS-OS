/**
 * @fileoverview W4-D — the Read API's client of the Preparation owner's MIGRATED-BASELINE resolution
 * (`preparation.getMigratedBaselinePreparation` v1, MIGRATION_ROADMAP §M13.4 / §M14; PLATFORM_ARCHITECTURE §R10).
 *
 *   userId  →  the persisted migrated-baseline preparation id, as the Spring Preparation owner states it
 *
 * The owner is the SOLE authority for that mapping. This client only asks, validates what it is told, and classifies the
 * outcome into one of six DISTINCT, never-merged semantic results. It:
 *
 *  - calls ONLY the accepted owner route (`GET /v1/internal/preparation/migrated-baseline?userId=`); there is no selected,
 *    newest, oldest or any other Preparation query here, and no fallback to one;
 *  - derives, computes, guesses, caches or stores NOTHING — the id exists only in the owner's answer and in the returned
 *    value (the client is stateless: no map, no table, no L4 access, no checkpoint field);
 *  - trusts nothing it was not strictly told: a 200 is a SUCCESS only if the body is the contract's response, its `userId`
 *    echoes the requested learner and its `origin` is exactly the baseline constant — otherwise the answer is unusable and
 *    is NOT repaired;
 *  - treats "no baseline" as such ONLY when the owner says so in its own typed vocabulary. A bare `NOT_FOUND` (a wrong base
 *    URL, a wrong path, a route the owner does not expose) is a capability / configuration failure, never "this learner
 *    has no baseline" — mixing the two would silently attribute learner data to nothing.
 *
 * Outcomes are RETURNED, not thrown. Only a caller bug (a `userId` that is not a UUID) throws.
 */

import {
  MIGRATED_BASELINE_PREPARATION_ORIGIN,
  isGetMigratedBaselinePreparationRequest,
  isGetMigratedBaselinePreparationResponse,
  migratedBaselineFailureOf,
  type generated,
} from "@kpss/contracts";

import { createSourceHttpClient, type SourceBody, type SourceTraceContext } from "./http-source-client.js";
import { SourceClientUsageError, type SourceTransportFailureReason } from "./source-errors.js";

/** The ONE place the owner route is spelled. */
export const MIGRATED_BASELINE_PREPARATION_PATH = "/v1/internal/preparation/migrated-baseline" as const;

/** Why an owner answer was unusable. None of these ever carries the raw body, URL or credential. */
export type InvalidResponseReason =
  | "malformed_body" // empty, not JSON, not UTF-8 or over the byte cap
  | "invalid_payload" // JSON, but not the contract's success response (shape, UUIDs, origin)
  | "user_echo_mismatch" // a valid response about a DIFFERENT learner
  | "untyped_not_found" // a 404 without the owner's typed code (wrong URL / absent route) — NOT "no baseline"
  | "untyped_conflict" // a 409 without the owner's typed code
  | "unexpected_status"; // any other status (3xx, other 4xx, non-transient 5xx)

export type MigratedBaselineResolution =
  /** The owner stated the learner's migrated-baseline Preparation. */
  | {
      readonly outcome: "SUCCESS";
      readonly userId: string;
      readonly preparationId: string;
      readonly origin: generated.MigratedBaselinePreparationOrigin;
    }
  /** The owner's migration state PROVES the learner has no baseline (typed 404). Terminal. */
  | { readonly outcome: "NO_BASELINE" }
  /** The owner's own state contradicts itself (typed 409). Terminal; never "no baseline", never another Preparation. */
  | { readonly outcome: "INTEGRITY_VIOLATION" }
  /** The owner refused this workload (401 / 403): a credential / allowlist configuration problem. Not retried. */
  | { readonly outcome: "AUTH_CONFIG_FAILURE"; readonly status: 401 | 403 }
  /** The answer cannot be trusted or does not mean what the contract says. Not retried, not repaired. */
  | { readonly outcome: "INVALID_RESPONSE"; readonly reason: InvalidResponseReason }
  /** No usable answer after every configured attempt (transient). */
  | { readonly outcome: "UNAVAILABLE"; readonly reason: SourceTransportFailureReason; readonly attempts: number };

/** The bounded, low-cardinality label of an outcome — the ONLY dimension an observer receives. */
export type MigratedBaselineOutcomeLabel = "success" | "no_baseline" | "integrity" | "auth" | "unavailable" | "invalid_response";

/**
 * What an observer hears about a finished resolution. Every dimension is bounded; the learner id, the Preparation id,
 * the query string and the credential are deliberately NOT part of it.
 */
export interface MigratedBaselineObservation {
  readonly owner: "preparation";
  readonly operation: "migrated_baseline_resolution";
  readonly outcome: MigratedBaselineOutcomeLabel;
  readonly attempts: number;
}

export interface MigratedBaselineClientOptions {
  readonly baseUrl: string;
  /** The Spring Preparation destination's own pair credential — never another owner's, never a generic secret. */
  readonly credential: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
  readonly delay?: (retry: number) => Promise<void>;
  /** Optional, fire-and-forget; an observer that throws never changes the outcome. */
  readonly observer?: (observation: MigratedBaselineObservation) => void;
}

export interface MigratedBaselineClient {
  resolveMigratedBaseline(userId: string, trace?: SourceTraceContext): Promise<MigratedBaselineResolution>;
}

const LABELS: Record<MigratedBaselineResolution["outcome"], MigratedBaselineOutcomeLabel> = {
  SUCCESS: "success",
  NO_BASELINE: "no_baseline",
  INTEGRITY_VIOLATION: "integrity",
  AUTH_CONFIG_FAILURE: "auth",
  UNAVAILABLE: "unavailable",
  INVALID_RESPONSE: "invalid_response",
};

function invalid(reason: InvalidResponseReason): MigratedBaselineResolution {
  return { outcome: "INVALID_RESPONSE", reason };
}

function classifyOwnerAnswer(status: number, body: SourceBody, requestedUserId: string): MigratedBaselineResolution {
  if (status === 200) {
    if (body.state !== "json") return invalid("malformed_body");
    if (!isGetMigratedBaselinePreparationResponse(body.value)) return invalid("invalid_payload");
    if (body.value.userId.toLowerCase() !== requestedUserId) return invalid("user_echo_mismatch");
    return {
      outcome: "SUCCESS",
      userId: requestedUserId,
      preparationId: body.value.preparationId.toLowerCase(),
      origin: MIGRATED_BASELINE_PREPARATION_ORIGIN,
    };
  }
  if (status === 401 || status === 403) return { outcome: "AUTH_CONFIG_FAILURE", status };

  const failure = body.state === "json" ? migratedBaselineFailureOf(body.value) : null;
  if (status === 404) {
    return failure === "NO_MIGRATED_BASELINE_PREPARATION" ? { outcome: "NO_BASELINE" } : invalid("untyped_not_found");
  }
  if (status === 409) {
    return failure === "MIGRATION_BASELINE_INTEGRITY_VIOLATION" ? { outcome: "INTEGRITY_VIOLATION" } : invalid("untyped_conflict");
  }
  return invalid("unexpected_status");
}

export function createMigratedBaselineClient(options: MigratedBaselineClientOptions): MigratedBaselineClient {
  const http = createSourceHttpClient({
    baseUrl: options.baseUrl,
    credential: options.credential,
    timeoutMs: options.timeoutMs,
    maxAttempts: options.maxAttempts,
    delay: options.delay,
  });

  function observe(outcome: MigratedBaselineResolution["outcome"], attempts: number): void {
    if (!options.observer) return;
    try {
      options.observer({ owner: "preparation", operation: "migrated_baseline_resolution", outcome: LABELS[outcome], attempts });
    } catch {
      // an observer must never change what the caller learns
    }
  }

  return {
    async resolveMigratedBaseline(userId: string, trace?: SourceTraceContext): Promise<MigratedBaselineResolution> {
      if (!isGetMigratedBaselinePreparationRequest({ userId })) {
        throw new SourceClientUsageError("resolveMigratedBaseline requires the learner id as a UUID.");
      }
      const requestedUserId = userId.toLowerCase();
      const result = await http.getJson({ path: MIGRATED_BASELINE_PREPARATION_PATH, query: { userId: requestedUserId }, trace });
      const resolution: MigratedBaselineResolution =
        result.kind === "failed"
          ? { outcome: "UNAVAILABLE", reason: result.reason, attempts: result.attempts }
          : classifyOwnerAnswer(result.status, result.body, requestedUserId);
      observe(resolution.outcome, result.attempts);
      return resolution;
    },
  };
}
