/**
 * @fileoverview W0-X3 FINAL G3 — REAL isolated-TEST integration proof for the
 * critical-journey fixture lifecycle.
 *
 * Provisions all four fixtures for a THROWAWAY learner against the real isolated
 * TEST database, verifies the rows exist, tears them down, and verifies they are
 * gone — then removes the throwaway learner. It never touches the shared E2E
 * learner and never touches production (the ports guard every write).
 *
 * Skips gracefully when the isolated TEST project is not configured locally.
 * Under `KPSS_CJ_FIXTURE_GATE=1` a missing / unreachable TEST project FAILS
 * instead of skipping.
 */

import { randomUUID } from "node:crypto";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTestEnvironmentFromEnv, type TestEnvironment } from "@/db/__tests__/test-env";
import {
  provisionCriticalJourneyFixtures,
  teardownCriticalJourneyFixtures,
  type RunScopedFixtureContract,
} from "../../../../e2e/support/critical-journey-fixtures";
import {
  createLiveFixturePorts,
  resolveFixtureDbs,
} from "../../../../e2e/support/critical-journey-ports";

loadEnv({ path: ".env.test.local" });
loadEnv({ path: ".env.test" });

function gateActive(): boolean {
  return process.env.KPSS_CJ_FIXTURE_GATE === "1" || process.env.KPSS_CJ_FIXTURE_GATE === "true";
}

function resolveOrNull(): TestEnvironment | null {
  try {
    return resolveTestEnvironmentFromEnv({ ...process.env, NEXT_PUBLIC_SUPABASE_URL: undefined });
  } catch {
    return null;
  }
}

const GATE = gateActive();
const CONFIG_PRESENT = resolveOrNull() !== null;

// LF-1: when the isolated TEST project is not even configured and we are NOT in
// gate mode, this suite is an explicit SKIP with a visible reason — never a
// green test with zero assertions. Under KPSS_CJ_FIXTURE_GATE=1 it always runs
// (and `beforeAll` throws — fail-closed — if the project is unreachable).
const describeMaybe = !CONFIG_PRESENT && !GATE ? describe.skip : describe;

describeMaybe("W0-X3: critical-journey fixture lifecycle — REAL isolated TEST project", () => {
  let env: TestEnvironment | null = null;
  let ready = false;
  let skipReason: string | null = null;
  let close: (() => Promise<void>) | null = null;
  let ports: ReturnType<typeof createLiveFixturePorts>["ports"] | null = null;
  /** Core DB (profiles, auth). */
  let sql: postgres.Sql | null = null;
  /** Planner service DB (program_days, tasks) — aliases `sql` in colocated mode. */
  let plannerSql: postgres.Sql | null = null;
  /** Progress service DB (sr_items, wrong_answers) — aliases `sql` in colocated mode. */
  let progressSql: postgres.Sql | null = null;
  let learnerId: string | null = null;
  let learnerEmail = "";
  let contract: RunScopedFixtureContract | null = null;

  beforeAll(async () => {
    env = resolveOrNull();
    if (!env) {
      if (GATE) {
        throw new Error(
          "[cj-fixtures live] KPSS_CJ_FIXTURE_GATE=1 but the isolated TEST project is not configured — FAIL CLOSED.",
        );
      }
      skipReason = "isolated TEST project not configured";
      return;
    }
    try {
      // Fast reachability probe FIRST — a short connect timeout so a dead TEST
      // pooler bails this suite in ~6s instead of hanging a worker for ~30s and
      // starving other suites under parallel load. Only after it succeeds do we
      // stand up the real (longer-timeout) ports.
      const probe = postgres(env.databaseUrl, { prepare: false, connect_timeout: 6, max: 1 });
      try {
        await probe`select 1`;
      } finally {
        await probe.end({ timeout: 1 }).catch(() => {});
      }

      const handle = createLiveFixturePorts(env);
      ports = handle.ports;
      close = handle.close;
      sql = postgres(env.databaseUrl, { prepare: false, connect_timeout: 20, max: 1 });
      await sql`select 1`;

      // E1 SERVICE TEST TOPOLOGY — verify the run-owned rows in the OWNER DB.
      // In `split` mode Planner/Progress tables live in their own service
      // databases; in `colocated` mode they alias Core.
      const dbs = resolveFixtureDbs(env.databaseUrl);
      if (dbs.mode === "split") {
        plannerSql = postgres(dbs.plannerUrl, { prepare: false, connect_timeout: 20, max: 1 });
        progressSql = postgres(dbs.progressUrl, { prepare: false, connect_timeout: 20, max: 1 });
        await plannerSql`select 1`;
        await progressSql`select 1`;
      } else {
        plannerSql = sql;
        progressSql = sql;
      }

      // throwaway learner — NOT the shared E2E learner
      const admin = createClient(env.url, env.serviceRole, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      learnerEmail = `x3-cj-live-learner-${randomUUID()}@kpss-os.test`;
      const created = await admin.auth.admin.createUser({
        email: learnerEmail,
        password: `Aa1!${randomUUID()}`,
        email_confirm: true,
      });
      if (created.error || !created.data.user) {
        throw new Error(`throwaway learner create failed: ${created.error?.message ?? "no user"}`);
      }
      learnerId = created.data.user.id;
      ready = true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (GATE) {
        // fail-closed: gate mode must never skip/pass on an unreachable TEST env
        throw new Error(`[cj-fixtures live] KPSS_CJ_FIXTURE_GATE=1 setup failed — FAIL CLOSED: ${message}`);
      }
      skipReason = `TEST infra unavailable (${message})`;
      ready = false;
    }
  }, 90_000);

  afterAll(async () => {
    if (ports && contract) {
      await teardownCriticalJourneyFixtures(ports, contract).catch(() => {});
    }
    if (learnerId && env) {
      const admin = createClient(env.url, env.serviceRole, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      await admin.auth.admin.deleteUser(learnerId).catch(() => {});
    }
    await close?.().catch(() => {});
    await sql?.end({ timeout: 5 }).catch(() => {});
    if (plannerSql && plannerSql !== sql) await plannerSql.end({ timeout: 5 }).catch(() => {});
    if (progressSql && progressSql !== sql) await progressSql.end({ timeout: 5 }).catch(() => {});
  });

  it("provisions all four fixtures, they exist in the TEST DB, then teardown removes exactly them", async (ctx) => {
    if (!ready) {
      // LF-1: explicit skip with a visible reason — never a 0-assertion green.
      // (Gate mode never reaches here — `beforeAll` already threw fail-closed.)
      ctx.skip(`live TEST integration proof not run: ${skipReason ?? "TEST infra unavailable"}`);
      return;
    }
    if (!ports || !sql || !plannerSql || !progressSql || !learnerId) {
      throw new Error("[cj-fixtures live] ready but ports/sql/learner missing — invariant broken");
    }

    // --- provision ---
    contract = await provisionCriticalJourneyFixtures(ports, {
      runId: `x3-e2e-live-${Date.now().toString(36)}`,
      e2eEmail: learnerEmail,
    });

    expect(contract.e2eLearnerId).toBe(learnerId);
    expect(contract.disposableAccount.userId).not.toBe(learnerId);
    expect(contract.disposableAccount.email).not.toBe(learnerEmail);
    expect(contract.practice.url).toBe("/notlar/cografya/COG-01-turkiyenin-cografi-konumu");

    // --- verify rows exist (each in its OWNER service DB) ---
    const srRows = await progressSql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM sr_items
      WHERE id = ${contract.sr.itemId}::uuid AND user_id = ${learnerId}::uuid
        AND status = 'aktif' AND next_review_date <= CURRENT_DATE
    `;
    expect(srRows[0].n, "run-owned DUE sr_items row exists in the Progress DB").toBe(1);

    const taskRows = await plannerSql<{ title: string; status: string }[]>`
      SELECT title, status FROM tasks
      WHERE id = ${contract.planner.taskId}::uuid AND user_id = ${learnerId}::uuid
    `;
    expect(taskRows).toHaveLength(1);
    expect(taskRows[0].title).toBe(contract.planner.marker);
    expect(taskRows[0].status).toBe("bekliyor");

    const { data: dispUser } = await createClient(env!.url, env!.serviceRole, {
      auth: { autoRefreshToken: false, persistSession: false },
    }).auth.admin.getUserById(contract.disposableAccount.userId);
    expect(dispUser.user?.id, "disposable auth user exists").toBe(contract.disposableAccount.userId);

    // --- teardown ---
    const errors = await teardownCriticalJourneyFixtures(ports, contract);
    expect(errors, "teardown reports no errors").toEqual([]);

    // --- verify exactly the run-owned rows are gone (owner service DBs) ---
    const srAfter = await progressSql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM sr_items WHERE id = ${contract.sr.itemId}::uuid
    `;
    expect(srAfter[0].n).toBe(0);

    const taskAfter = await plannerSql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM tasks WHERE id = ${contract.planner.taskId}::uuid
    `;
    expect(taskAfter[0].n).toBe(0);

    // E1-B: both export sentinels AND any dependent SR rows are gone.
    const eo = contract.exportOwnership;
    const ownerWaAfter = await progressSql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM wrong_answers WHERE id = ${eo.ownerSentinel.wrongAnswerId}::uuid
    `;
    expect(ownerWaAfter[0].n, "owner export sentinel removed").toBe(0);
    const ownerSrAfter = await progressSql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM sr_items WHERE wrong_answer_id = ${eo.ownerSentinel.wrongAnswerId}::uuid
    `;
    expect(ownerSrAfter[0].n, "owner dependent SR row removed").toBe(0);
    const foreignWaAfter = await progressSql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM wrong_answers WHERE id = ${eo.foreignSentinel.wrongAnswerId}::uuid
    `;
    expect(foreignWaAfter[0].n, "foreign export sentinel removed").toBe(0);
    const foreignSrAfter = await progressSql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM sr_items WHERE wrong_answer_id = ${eo.foreignSentinel.wrongAnswerId}::uuid
    `;
    expect(foreignSrAfter[0].n, "foreign dependent SR row removed").toBe(0);

    // teardown removed ONLY the exact run-owned rows: the throwaway learner has
    // no SR rows left in the Progress DB and its Core profile row is untouched.
    const learnerSrLeft = await progressSql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM sr_items WHERE user_id = ${learnerId}::uuid
    `;
    expect(learnerSrLeft[0].n, "run-owned SR rows removed by exact id").toBe(0);
    const learnerProfileLeft = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM profiles WHERE user_id = ${learnerId}::uuid
    `;
    expect(learnerProfileLeft[0].n, "learner profile NOT touched by fixture teardown").toBe(1);

    const { data: goneUser } = await createClient(env!.url, env!.serviceRole, {
      auth: { autoRefreshToken: false, persistSession: false },
    }).auth.admin.getUserById(contract.disposableAccount.userId);
    expect(goneUser.user, "disposable auth user removed").toBeNull();

    const { data: goneForeign } = await createClient(env!.url, env!.serviceRole, {
      auth: { autoRefreshToken: false, persistSession: false },
    }).auth.admin.getUserById(eo.foreignSentinel.userId);
    expect(goneForeign.user, "foreign disposable auth user removed").toBeNull();

    contract = null; // afterAll no longer needs to clean it
  }, 90_000);
});
