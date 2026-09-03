/**
 * @fileoverview W0-C3 — CI / security-gate fail-closed helper.
 *
 * A security-critical integration suite (e.g. cross-user isolation) may skip
 * when its TEST infrastructure is unreachable during an ordinary local run.
 * It must NEVER do that in CI / a pre-cutover security gate: a missing security
 * environment there is a FAILURE, not a green skipped gate.
 *
 * Gate mode is on when `CI=true` (set by GitHub Actions / GitLab / CircleCI /
 * most CI) OR `KPSS_SECURITY_GATE=1` (explicit opt-in for a dedicated gate job).
 */

export type EnvLike = Record<string, string | undefined>;

/** True when unmet security prerequisites must fail rather than skip. */
export function isSecurityGateMode(env: EnvLike = process.env): boolean {
  return env.KPSS_SECURITY_GATE === "1" || env.CI === "true";
}

/** Thrown when a security gate cannot be satisfied. */
export class SecurityGateFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecurityGateFailure";
  }
}

/**
 * In gate mode: throw {@link SecurityGateFailure} (the suite fails).
 * Otherwise: return `reason` so the caller can skip with a clear message.
 */
export function securityGateOrSkip(reason: string, env: EnvLike = process.env): string {
  if (isSecurityGateMode(env)) {
    throw new SecurityGateFailure(
      `SECURITY GATE FAILURE — ${reason}. This gate must not pass while the ` +
        "security property is unproven. Provide the isolated TEST Supabase project " +
        "(.env.test.local: KPSS_TEST_ENV=true, TEST_SUPABASE_URL, TEST_SUPABASE_ANON_KEY, " +
        "TEST_SUPABASE_SERVICE_ROLE, TEST_DATABASE_URL), or unset CI / KPSS_SECURITY_GATE " +
        "for a local run.",
    );
  }
  return reason;
}
