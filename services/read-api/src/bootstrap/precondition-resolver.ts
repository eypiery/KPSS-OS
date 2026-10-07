/**
 * @fileoverview W4-J precondition resolution for the historical study-session bootstrap: asks the Account owner whether
 * the learner may be projected (W4-H answer) and, only if so, which baseline preparation to attach to
 * (W4-D answer). Outcomes are RETURNED as a discriminated union; no owner failure, thrown error or caller bug escapes.
 *
 * Stateless: no cache, no L4 access. Eligibility is always checked first; the baseline is never asked for a learner the
 * owner did not state eligible.
 */

import type { BootstrapFailureCode } from "./types.js";

/**
 * Structural ports over the two owner answers. The resolver names neither owner client (the scope fence keeps the
 * clients uncomposed); the W4-H / W4-D clients satisfy these shapes through a thin adapter at the composition root.
 * Each port RETURNS its outcome; a throw is tolerated and mapped to `failed`.
 */
export interface AccountEligibilityPort {
  check(userId: string, trace?: unknown): Promise<
    | { readonly outcome: "ELIGIBLE" }
    | { readonly outcome: "NOT_ELIGIBLE" }
    | { readonly outcome: "NOT_ESTABLISHED" }
    | { readonly outcome: "AUTH_CONFIG_FAILURE" | "INVALID_RESPONSE" | "UNAVAILABLE" }
  >;
}

export interface BaselinePreparationPort {
  resolve(userId: string, trace?: unknown): Promise<
    | { readonly outcome: "SUCCESS"; readonly preparationId: string }
    | { readonly outcome: "NO_BASELINE" }
    | { readonly outcome: "INTEGRITY_VIOLATION" | "AUTH_CONFIG_FAILURE" | "INVALID_RESPONSE" | "UNAVAILABLE" }
  >;
}

export type PreconditionFailureCode = Extract<BootstrapFailureCode, "ELIGIBILITY_UNAVAILABLE" | "BASELINE_UNAVAILABLE">;

export type PreconditionResolution =
  /** Eligible learner with the owner-stated baseline preparation. */
  | { readonly status: "ready"; readonly userId: string; readonly preparationId: string }
  /** The owner states the learner is not eligible, or has no eligibility statement. */
  | { readonly status: "ineligible"; readonly userId: string; readonly reason: "not_eligible" | "not_established" }
  /** Eligible learner, but the Preparation owner proves there is no migrated baseline. */
  | { readonly status: "no_baseline"; readonly userId: string }
  /** An owner could not give a trustworthy answer (or a client threw). `message` carries no business identifier. */
  | { readonly status: "failed"; readonly userId: string; readonly code: PreconditionFailureCode; readonly message: string };

export interface PreconditionResolverDeps {
  readonly eligibility: AccountEligibilityPort;
  readonly baseline: BaselinePreparationPort;
}

export interface PreconditionResolver {
  resolve(userId: string, trace?: unknown): Promise<PreconditionResolution>;
}

export function createPreconditionResolver(deps: PreconditionResolverDeps): PreconditionResolver {
  const failed = (userId: string, code: PreconditionFailureCode, message: string): PreconditionResolution => ({ status: "failed", userId, code, message });
  const errorName = (e: unknown): string => (e instanceof Error ? e.name : "NonError");

  return {
    async resolve(userId: string, trace?: unknown): Promise<PreconditionResolution> {
      let eligibility;
      try {
        eligibility = await deps.eligibility.check(userId, trace);
      } catch (e) {
        return failed(userId, "ELIGIBILITY_UNAVAILABLE", `eligibility query threw ${errorName(e)}`);
      }
      switch (eligibility.outcome) {
        case "ELIGIBLE":
          break;
        case "NOT_ELIGIBLE":
          return { status: "ineligible", userId, reason: "not_eligible" };
        case "NOT_ESTABLISHED":
          return { status: "ineligible", userId, reason: "not_established" };
        default:
          return failed(userId, "ELIGIBILITY_UNAVAILABLE", `eligibility query ${eligibility.outcome}`);
      }

      let baseline;
      try {
        baseline = await deps.baseline.resolve(userId, trace);
      } catch (e) {
        return failed(userId, "BASELINE_UNAVAILABLE", `baseline query threw ${errorName(e)}`);
      }
      switch (baseline.outcome) {
        case "SUCCESS":
          return { status: "ready", userId, preparationId: baseline.preparationId };
        case "NO_BASELINE":
          return { status: "no_baseline", userId };
        default:
          return failed(userId, "BASELINE_UNAVAILABLE", `baseline query ${baseline.outcome}`);
      }
    },
  };
}
