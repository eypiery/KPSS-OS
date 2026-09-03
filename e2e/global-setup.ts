/**
 * @fileoverview W0-X3 — Playwright globalSetup for the critical-journey browser gate.
 *
 * Provisions the deterministic, run-scoped, isolated-TEST fixture state the 14
 * CURRENTLY_RUNNABLE journeys need, then writes a machine-readable contract the
 * specs consume. FAIL-CLOSED: if the isolated TEST environment is unavailable or
 * ANY fixture cannot be created, this throws and Playwright aborts the whole
 * browser run — it never degrades into per-journey skips + partial green.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import {
  assertIsolatedTestEnv,
  deriveRunId,
  FIXTURE_CONTRACT_PATH,
  provisionAndPersistFixtureContract,
  toSafeMetadata,
} from "./support/critical-journey-fixtures";
import { createLiveFixturePorts } from "./support/critical-journey-ports";

/**
 * Provision only when this is a real browser-gate run: CI, an explicit
 * KPSS_TEST_ENV=true, or credentials already present. A bare local
 * `npx playwright test` (no TEST config) skips provisioning gracefully — the
 * authenticated spec block then `test.skip`s on the missing shared credentials,
 * exactly as before. CI's fail-closed preflight already forbids that path in CI.
 */
function shouldProvision(): boolean {
  return (
    process.env.CI === "true" ||
    process.env.KPSS_TEST_ENV === "true" ||
    Boolean(process.env.E2E_TEST_EMAIL)
  );
}

export default async function globalSetup(): Promise<void> {
  // Local convenience only — CI passes TEST_* directly in the job env.
  loadEnv({ path: ".env.test.local" });
  loadEnv({ path: ".env.test" });

  if (!shouldProvision()) {
    console.log(
      "[cj-fixtures] no TEST environment / credentials — skipping fixture provisioning " +
        "(local dev). The authenticated journeys will test.skip; CI fail-closes this path.",
    );
    return;
  }

  const runId = deriveRunId();

  // 1. Fail closed unless this is genuinely the isolated TEST project.
  const env = assertIsolatedTestEnv(process.env);

  const e2eEmail = process.env.E2E_TEST_EMAIL;
  if (!e2eEmail) {
    throw new Error(
      "[cj-fixtures] E2E_TEST_EMAIL is required — the shared TEST learner anchors every run-owned fixture.",
    );
  }

  const { ports, close } = createLiveFixturePorts(env);
  try {
    // 2. Provision all four fixtures, then persist the contract. MF-1: if the
    //    write fails, provisionAndPersistFixtureContract rolls back the
    //    provisioned state exactly (globalTeardown would find no contract file).
    const contract = await provisionAndPersistFixtureContract(
      ports,
      { runId, e2eEmail },
      async (c) => {
        await mkdir(path.dirname(FIXTURE_CONTRACT_PATH), { recursive: true });
        await writeFile(FIXTURE_CONTRACT_PATH, `${JSON.stringify(c, null, 2)}\n`, { mode: 0o600 });
      },
    );

    // 3. Announce with SAFE metadata only (no password / URL / token).
    console.log(
      `[cj-fixtures] run ${runId} provisioned against TEST project ${env.projectRef}:`,
      JSON.stringify(toSafeMetadata(contract)),
    );
  } catch (err) {
    console.error(
      `::error::[cj-fixtures] globalSetup FAILED for run ${runId} — the browser gate is aborted (fail-closed). ` +
        (err instanceof Error ? err.message : String(err)),
    );
    throw err instanceof Error ? err : new Error(`[cj-fixtures] globalSetup failed for run ${runId}`);
  } finally {
    await close();
  }
}
