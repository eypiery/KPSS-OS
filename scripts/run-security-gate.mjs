/**
 * @fileoverview W0-C6 Part 2 — local runner for the C3 cross-user security gate
 * in FAIL-CLOSED mode. Cross-platform (no `cross-env` dependency).
 *
 *   node scripts/run-security-gate.mjs
 *
 * Sets KPSS_SECURITY_GATE=1 + KPSS_TEST_ENV=true, then runs the C3 integration
 * suite. Requires the isolated TEST_* Supabase configuration (`.env.test.local`);
 * with the gate on, a missing / unreachable TEST project FAILS (never a green
 * skip). CI uses `.github/workflows/security-gate.yml` with the same semantics.
 */

import { spawnSync } from "node:child_process";

const env = { ...process.env, KPSS_SECURITY_GATE: "1", KPSS_TEST_ENV: "true" };

const result = spawnSync(
  "npx",
  ["vitest", "run", "-c", "vitest.integration.config.ts", "src/test/cross-user-isolation.integration.test.ts"],
  { stdio: "inherit", env, shell: true },
);

process.exit(result.status ?? 1);
