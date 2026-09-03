/**
 * @fileoverview Read-Only Test Database Adapter for M33 Reconciliation (W0-G4 Completion / M33).
 *
 * Implements a bounded, test-only read adapter feeding actual Supabase TEST environment
 * rows into the C4 reconciliation core.
 *
 * Strict Guards:
 * 1. Requires KPSS_TEST_ENV=true and dedicated TEST_* variables.
 * 2. Fail-closed against known production project references.
 * 3. Never prints passwords, JWTs, or full connection strings in logs.
 * 4. Strictly queries a bounded explicit column list (zero SELECT *).
 * 5. Deterministic sorting and conversion to C4 ReconcilableRow.
 * 6. Isolated in test namespace — zero mutation code inside C4 production core.
 */

import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";
import type { ReconcilableRow } from "@/lib/migration/reconciliation";

// Ensure test environment variables from .env.test.local / .env.test are loaded
config({ path: ".env.test.local" });
config({ path: ".env.test" });

/** Known production project references — fail-closed deny-list */
const KNOWN_PRODUCTION_PROJECT_REFS = new Set<string>(["kqovzwfxnwrjhzqddpoc"]);
export const PRODUCTION_OWNER_USER_ID = "ce6772a9-683b-4541-a66b-3e27e52cf123";

export interface TestDbEnvironment {
  url: string;
  anonKey: string;
  serviceRole: string;
  databaseUrl: string;
  projectRef: string;
}

function extractProjectRef(supabaseUrl: string): string {
  const match = /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/i.exec(supabaseUrl.trim());
  if (!match) {
    throw new Error("extractProjectRef: TEST_SUPABASE_URL is not in expected `https://<ref>.supabase.co` format.");
  }
  return match[1].toLowerCase();
}

/**
 * Checks whether the test environment is configured and ready.
 */
export function isTestEnvironmentConfigured(): boolean {
  if (process.env.KPSS_TEST_ENV !== "true") return false;
  const dbUrl = process.env.TEST_DATABASE_URL;
  if (!dbUrl || dbUrl.includes("placeholder") || dbUrl.trim().length === 0) return false;
  const supaUrl = process.env.TEST_SUPABASE_URL;
  if (!supaUrl || supaUrl.includes("placeholder") || supaUrl.trim().length === 0) return false;
  return true;
}

/**
 * Checks whether M33 gate mode is explicitly active.
 * When active, missing or unreachable TEST infrastructure fails the test rather than skipping.
 */
export function isM33GateModeActive(): boolean {
  return (
    process.env.KPSS_M33_TEST_GATE === "1" ||
    process.env.KPSS_M33_TEST_GATE === "true" ||
    process.env.KPSS_TEST_GATE === "1" ||
    process.env.KPSS_TEST_GATE === "true"
  );
}

/**
 * X3-R2 MEDIUM-1 — a BOUNDED connectivity preflight.
 *
 * Resolves deterministically within `timeoutMs` (default 8s, deliberately far
 * below the 20s Vitest `hookTimeout`) so an unreachable isolated TEST pooler
 * becomes an explicit skip / fail-closed decision BEFORE Vitest kills the
 * enclosing `beforeAll`. Never throws; always closes its client.
 */
export async function probeTestDbConnectivity(
  timeoutMs = 8000,
): Promise<{ reachable: boolean; reason?: string }> {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl || databaseUrl.includes("placeholder") || databaseUrl.trim().length === 0) {
    return { reachable: false, reason: "TEST_DATABASE_URL not configured" };
  }
  const sql = postgres(databaseUrl, {
    prepare: false,
    connect_timeout: Math.max(1, Math.ceil(timeoutMs / 1000)),
    idle_timeout: 1,
    max: 1,
  });
  try {
    await Promise.race([
      sql`select 1`,
      new Promise((_resolve, reject) =>
        setTimeout(
          () => reject(new Error(`connectivity probe exceeded ${timeoutMs}ms`)),
          timeoutMs,
        ).unref?.(),
      ),
    ]);
    return { reachable: true };
  } catch (err) {
    return { reachable: false, reason: err instanceof Error ? err.message : String(err) };
  } finally {
    await sql.end({ timeout: 1 }).catch(() => {});
  }
}

export type M33EnvDecision =
  | { action: "run" }
  | { action: "skip"; reason: string }
  | { action: "fail"; reason: string };

/**
 * X3-R2 MEDIUM-1 — the pure gate/environment decision for M33.
 *
 *   non-gate + not configured             -> skip  (BLOCKED_EXTERNAL, local)
 *   non-gate + configured but unreachable -> skip  (BLOCKED_EXTERNAL, local)
 *   gate + not configured                 -> fail  (fail-closed)
 *   gate + configured but unreachable     -> fail  (fail-closed)
 *   configured + reachable                -> run
 */
export function decideM33Environment(input: {
  configured: boolean;
  reachable: boolean;
  reachableReason?: string;
  gate: boolean;
}): M33EnvDecision {
  if (!input.configured) {
    return input.gate
      ? {
          action: "fail",
          reason:
            "gate mode active but the isolated TEST environment is not configured " +
            "(KPSS_TEST_ENV=true + TEST_* required)",
        }
      : { action: "skip", reason: "isolated TEST environment not configured (local, non-gate)" };
  }
  if (!input.reachable) {
    const why = input.reachableReason ? ` — ${input.reachableReason}` : "";
    return input.gate
      ? { action: "fail", reason: `gate mode active but the isolated TEST database is unreachable${why}` }
      : { action: "skip", reason: `isolated TEST database unreachable (local, non-gate)${why}` };
  }
  return { action: "run" };
}

/**
 * Validates test environment variables with strict anti-production guards.
 */
export function assertTestEnvironmentSafety(context: string): TestDbEnvironment {
  if (process.env.KPSS_TEST_ENV !== "true") {
    throw new Error(
      `[${context}] KPSS_TEST_ENV=true marker is required — reconciliation against real database requires explicit test mode.`,
    );
  }

  const url = process.env.TEST_SUPABASE_URL;
  const anonKey = process.env.TEST_SUPABASE_ANON_KEY;
  const serviceRole = process.env.TEST_SUPABASE_SERVICE_ROLE;
  const databaseUrl = process.env.TEST_DATABASE_URL;

  const missing: string[] = [];
  if (!url) missing.push("TEST_SUPABASE_URL");
  if (!anonKey) missing.push("TEST_SUPABASE_ANON_KEY");
  if (!serviceRole) missing.push("TEST_SUPABASE_SERVICE_ROLE");
  if (!databaseUrl) missing.push("TEST_DATABASE_URL");

  if (missing.length > 0 || !url || !anonKey || !serviceRole || !databaseUrl) {
    throw new Error(`[${context}] Missing test environment variables: ${missing.join(", ")}`);
  }

  const projectRef = extractProjectRef(url);

  if (KNOWN_PRODUCTION_PROJECT_REFS.has(projectRef)) {
    throw new Error(
      `[${context}] TEST_SUPABASE_URL points to PRODUCTION project (${projectRef}) — execution strictly aborted (fail-closed).`,
    );
  }

  const prodUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (prodUrl) {
    let prodRef: string | null = null;
    try {
      prodRef = extractProjectRef(prodUrl);
    } catch {
      prodRef = null;
    }
    if (prodRef && prodRef === projectRef && KNOWN_PRODUCTION_PROJECT_REFS.has(prodRef)) {
      throw new Error(`[${context}] TEST_SUPABASE_URL matches production URL — execution strictly aborted.`);
    }
  }

  return { url, anonKey, serviceRole, databaseUrl, projectRef };
}

export interface TestWorkbookCardSeed {
  id: string;
  questionFace: string;
  answerFace: string;
}

/**
 * Test DB Reconciliation Adapter.
 */
export class TestDbReconciliationAdapter {
  private sqlClient: postgres.Sql | null = null;
  private adminClient: ReturnType<typeof createClient> | null = null;
  public readonly env: TestDbEnvironment;

  constructor() {
    this.env = assertTestEnvironmentSafety("TestDbReconciliationAdapter");
  }

  /**
   * Acquires a direct postgres connection to the isolated TEST database.
   */
  public async getSql(): Promise<postgres.Sql> {
    if (!this.sqlClient) {
      this.sqlClient = postgres(this.env.databaseUrl, {
        prepare: false,
        connect_timeout: 20,
        max: 2,
      });
    }
    return this.sqlClient;
  }

  /**
   * Acquires a Supabase admin client strictly targeting the TEST project.
   */
  private getAdminClient(): ReturnType<typeof createClient> {
    if (!this.adminClient) {
      this.adminClient = createClient(this.env.url, this.env.serviceRole, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
    }
    return this.adminClient;
  }

  /**
   * Fetches a valid topic ID from the curriculum catalog in the TEST database.
   */
  public async fetchAnyTopicId(): Promise<string> {
    const sql = await this.getSql();
    const rows = await sql<Array<{ id: string }>>`
      SELECT id FROM topics ORDER BY sort_order ASC, id ASC LIMIT 1
    `;
    if (rows.length === 0) {
      throw new Error("No topics found in TEST database. Run database seed first.");
    }
    return rows[0].id;
  }

  /**
   * Direct bounded read of `workbook_cards` for a specific learner.
   * Explicit bounded column list: id, user_id, topic_id, question_face, answer_face, created_at, updated_at.
   */
  public async fetchWorkbookCards(userId: string): Promise<ReconcilableRow[]> {
    const sql = await this.getSql();
    const rows = await sql<Array<{
      id: string;
      user_id: string;
      topic_id: string;
      question_face: string;
      answer_face: string;
      created_at: Date | string;
      updated_at: Date | string;
    }>>`
      SELECT id, user_id, topic_id, question_face, answer_face, created_at, updated_at
      FROM workbook_cards
      WHERE user_id = ${userId}
      ORDER BY id ASC
    `;

    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      topicId: r.topic_id,
      questionFace: r.question_face,
      answerFace: r.answer_face,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
    }));
  }

  /**
   * Authenticated RLS read of `workbook_cards` executed with `request.jwt.claims` for `sub: userId`.
   * Proves that PostgreSQL RLS policy `owner_all` isolates rows at the database engine level.
   */
  public async fetchWorkbookCardsViaRls(userId: string): Promise<ReconcilableRow[]> {
    const sql = await this.getSql();

    const rows = await sql.begin(async (tx) => {
      const claims = JSON.stringify({ sub: userId, role: "authenticated" });
      await tx`SELECT set_config('request.jwt.claims', ${claims}, true)`;
      await tx`SET LOCAL ROLE authenticated`;

      return await tx<Array<{
        id: string;
        user_id: string;
        topic_id: string;
        question_face: string;
        answer_face: string;
        created_at: Date | string;
        updated_at: Date | string;
      }>>`
        SELECT id, user_id, topic_id, question_face, answer_face, created_at, updated_at
        FROM workbook_cards
        ORDER BY id ASC
      `;
    });

    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      topicId: r.topic_id,
      questionFace: r.question_face,
      answerFace: r.answer_face,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
    }));
  }

  /**
   * Seeds known test rows for a learner with deterministic timestamps.
   */
  public async seedWorkbookCards(
    userId: string,
    topicId: string,
    cards: TestWorkbookCardSeed[],
    fixedTimestamp: string = "2026-09-02T12:00:00.000Z",
  ): Promise<void> {
    const sql = await this.getSql();
    for (const card of cards) {
      await sql`
        INSERT INTO workbook_cards (id, user_id, topic_id, question_face, answer_face, created_at, updated_at)
        VALUES (${card.id}, ${userId}, ${topicId}, ${card.questionFace}, ${card.answerFace}, ${fixedTimestamp}, ${fixedTimestamp})
      `;
    }
  }

  /**
   * Deletes all workbook_cards for a specific test learner.
   */
  public async cleanupWorkbookCards(userId: string): Promise<void> {
    if (userId === PRODUCTION_OWNER_USER_ID) {
      throw new Error("Refusing to delete records for PRODUCTION_OWNER_USER_ID");
    }
    const sql = await this.getSql();
    await sql`DELETE FROM workbook_cards WHERE user_id = ${userId}`;
  }

  /**
   * Creates a real disposable Supabase Auth user in the TEST project.
   */
  public async createTestAuthUser(): Promise<string> {
    const admin = this.getAdminClient();
    const email = `test-m33-${randomUUID()}@kpss-os.test`;
    const password = `Aa1!${randomUUID()}`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error || !data.user) {
      throw new Error(`createTestAuthUser failed: ${error?.message ?? "unknown error"}`);
    }
    return data.user.id;
  }

  /**
   * Deletes the disposable test user from the TEST project.
   */
  public async deleteTestAuthUser(userId: string): Promise<void> {
    if (userId === PRODUCTION_OWNER_USER_ID) {
      throw new Error("Refusing to delete PRODUCTION_OWNER_USER_ID");
    }
    const admin = this.getAdminClient();
    await admin.auth.admin.deleteUser(userId).catch(() => {});
  }

  /**
   * Gracefully terminates the postgres connection pool.
   */
  public async close(): Promise<void> {
    if (this.sqlClient) {
      await this.sqlClient.end({ timeout: 1 });
      this.sqlClient = null;
    }
  }
}
