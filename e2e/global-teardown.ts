/**
 * @fileoverview W0-X3 — Playwright globalTeardown for the critical-journey browser gate.
 *
 * Best-effort but EXPLICIT cleanup of ONLY the run-owned fixture state recorded
 * in the contract (exact ids — never a broad `DELETE WHERE user_id = ...`).
 * A leftover disposable auth user contaminates later CI runs, so an
 * un-cleaned-up fixture is surfaced loudly and fails this hook.
 */

import { readFile, rm } from "node:fs/promises";
import { config as loadEnv } from "dotenv";
import {
  assertIsolatedTestEnv,
  FIXTURE_CONTRACT_PATH,
  teardownCriticalJourneyFixtures,
  type RunScopedFixtureContract,
} from "./support/critical-journey-fixtures";
import { createLiveFixturePorts } from "./support/critical-journey-ports";

export default async function globalTeardown(): Promise<void> {
  loadEnv({ path: ".env.test.local" });
  loadEnv({ path: ".env.test" });

  let contract: RunScopedFixtureContract;
  try {
    contract = JSON.parse(await readFile(FIXTURE_CONTRACT_PATH, "utf8")) as RunScopedFixtureContract;
  } catch {
    // globalSetup never completed (or already torn down) — nothing to clean.
    return;
  }

  const env = assertIsolatedTestEnv(process.env);
  const { ports, close } = createLiveFixturePorts(env);

  let errors: string[] = [];
  try {
    errors = await teardownCriticalJourneyFixtures(ports, contract);
  } finally {
    await close();
    await rm(FIXTURE_CONTRACT_PATH, { force: true });
  }

  if (errors.length > 0) {
    console.error(
      `::error::[cj-fixtures] teardown for run ${contract.runId} left ${errors.length} item(s) uncleaned ` +
        `(later CI runs may be contaminated):\n  - ${errors.join("\n  - ")}`,
    );
    throw new Error(`[cj-fixtures] teardown incomplete for run ${contract.runId}: ${errors.join("; ")}`);
  }

  console.log(`[cj-fixtures] run ${contract.runId} torn down — all run-owned fixture state removed.`);
}
