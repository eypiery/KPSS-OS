/**
 * W13-RA (`WAVE13_EXECUTION_BRIEF.md` §4 W13-RA, W5-F24) — Pure precondition gate for `w5-ke-shadow-e2e.test.ts`.
 *
 * Lives outside `w5-ke-shadow-e2e.test.ts` so importing it in unit tests never registers or runs the E2E suite.
 * Fails iff `W5_KE_SHADOW_E2E_REQUIRED=1` and a prerequisite (recorded KE classpath or Docker engine) is missing.
 */

import type { KeJavaRuntime } from "../../../scripts/ke/run-parity";

export const W5_KE_SHADOW_E2E_REQUIRED_ENV = "W5_KE_SHADOW_E2E_REQUIRED" as const;

export const NO_DOCKER_ENGINE_REASON =
  "no Docker engine answers (the Spring half needs PostgreSQL 17 via Testcontainers)";

export type W5KeShadowE2eDecision =
  | { readonly kind: "run" }
  | { readonly kind: "skip"; readonly reason: string }
  | { readonly kind: "fail"; readonly reason: string };

export function w5KeShadowE2ePrecondition(
  runtime: KeJavaRuntime,
  dockerOk: boolean,
  env: Readonly<Record<string, string | undefined>> = process.env,
): W5KeShadowE2eDecision {
  const required = env[W5_KE_SHADOW_E2E_REQUIRED_ENV] === "1";

  if ("missing" in runtime) {
    if (required) {
      return { kind: "fail", reason: `KE classpath missing: ${runtime.missing}` };
    }
    return { kind: "skip", reason: runtime.missing };
  }

  if (!dockerOk) {
    if (required) {
      return { kind: "fail", reason: NO_DOCKER_ENGINE_REASON };
    }
    return { kind: "skip", reason: NO_DOCKER_ENGINE_REASON };
  }

  return { kind: "run" };
}
