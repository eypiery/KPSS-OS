/**
 * @fileoverview The M9.4 canaries (MIGRATION_ROADMAP §M11 Wave-1 exit gate:
 * "a canary background job runs through it idempotently; poison isolation
 * verified" and "a canary multi-step workflow survives a forced restart").
 *
 * These are the reusable-pattern PROOF, not business logic. The canary work
 * handler writes to `work_canary_ledger` keyed by a stable idempotency key
 * (`ON CONFLICT DO NOTHING`) — so at-least-once redelivery leaves exactly one
 * business effect. The canary workflow is a 2-step durable workflow that is
 * driven entirely from durable DB state (no in-memory orchestration).
 */

import type postgres from "postgres";
import type { WorkHandler } from "./work-runner.js";
import type { WorkQueue } from "./work-queue.js";
import type { WorkflowStore } from "./workflow-store.js";

export const CANARY_WORK_TYPE = "progress.work.canary";
export const CANARY_WORKFLOW_TYPE = "progress.workflow.canary";

/**
 * Idempotent canary handler. The "business effect" is: exactly one
 * `work_canary_ledger` row per `payload.idempotencyKey`. Re-execution under
 * at-least-once delivery is a safe no-op (the unique-key mechanism, §J7).
 *
 * `payload.poison === true` makes it always throw — used to prove poison
 * isolation / DLQ without starving healthy work.
 */
export function makeCanaryWorkHandler(sql: postgres.Sql): WorkHandler {
  return async ({ workId, payload }) => {
    if (payload.poison === true) {
      throw new Error(`canary poison work ${workId} — always fails`);
    }
    const idempotencyKey = typeof payload.idempotencyKey === "string" ? payload.idempotencyKey : workId;
    const workflowId = typeof payload.workflowId === "string" ? payload.workflowId : null;
    const note = typeof payload.note === "string" ? payload.note : "canary";
    await sql`
      INSERT INTO work_canary_ledger (idempotency_key, workflow_id, note)
      VALUES (${idempotencyKey}, ${workflowId}::uuid, ${note})
      ON CONFLICT (idempotency_key) DO NOTHING
    `;
  };
}

/** Count of distinct canary business effects for a workflow (for tests / smoke checks). */
export async function countCanaryEffects(sql: postgres.Sql, workflowId: string): Promise<number> {
  const [row] = await sql<{ n: string }[]>`
    SELECT count(*)::text AS n FROM work_canary_ledger WHERE workflow_id = ${workflowId}::uuid
  `;
  return Number(row?.n ?? 0);
}

/**
 * Drive the 2-step canary workflow to completion, claiming + running each step's
 * work inline. Pass `restart` to swap in a fresh `store` / `queue` / `sql`
 * between steps — proving the workflow survives a process restart with no
 * in-memory state. Returns the workflow id and its final revision.
 */
export async function driveCanaryWorkflow(
  deps: { store: WorkflowStore; queue: WorkQueue; sql: postgres.Sql },
  options: { leaseOwner?: string; restart?: () => { store: WorkflowStore; queue: WorkQueue; sql: postgres.Sql } } = {},
): Promise<{ workflowId: string; revision: number }> {
  const leaseOwner = options.leaseOwner ?? `canary-${Math.random().toString(36).slice(2, 8)}`;

  const created = await deps.store.create({
    workflowType: CANARY_WORKFLOW_TYPE,
    initialState: { step: "A" },
  });
  const workflowId = created.workflowId;

  // Step A: advance state + enqueue step-A work, atomically.
  await deps.store.transitionAndEnqueue(
    workflowId,
    0,
    { state: { step: "A", enqueued: "A" } },
    [
      {
        workType: CANARY_WORK_TYPE,
        payload: { idempotencyKey: `${workflowId}:A`, workflowId, note: "canary step A" },
        dedupeKey: `${workflowId}:A`,
      },
    ],
  );

  // --- optional forced restart between steps ---
  const s1 = options.restart ? options.restart() : deps;

  await runOneCanaryStep(s1, workflowId, leaseOwner);

  // Step B: advance state + enqueue step-B work, atomically (revision 1 -> 2).
  await s1.store.transitionAndEnqueue(
    workflowId,
    1,
    { state: { step: "B", enqueued: "B" } },
    [
      {
        workType: CANARY_WORK_TYPE,
        payload: { idempotencyKey: `${workflowId}:B`, workflowId, note: "canary step B" },
        dedupeKey: `${workflowId}:B`,
      },
    ],
  );

  const s2 = options.restart ? options.restart() : s1;
  await runOneCanaryStep(s2, workflowId, leaseOwner);

  // Finish (revision 2 -> 3).
  const done = await s2.store.complete(workflowId, 2, { step: "DONE" });
  return { workflowId, revision: done.revision };
}

async function runOneCanaryStep(
  deps: { queue: WorkQueue; sql: postgres.Sql },
  workflowId: string,
  leaseOwner: string,
): Promise<void> {
  const handler = makeCanaryWorkHandler(deps.sql);
  // small bounded retry loop in case the item is momentarily unavailable
  for (let i = 0; i < 20; i++) {
    const claims = await deps.queue.claim(leaseOwner, { batchSize: 5, leaseMs: 30_000, workTypes: [CANARY_WORK_TYPE] });
    const claim = claims.find((c) => (c.payload.workflowId as string) === workflowId);
    if (!claim) {
      if (claims.length > 0) {
        // release the ones we don't want by failing them fast? no — just skip; leases expire.
      }
      await new Promise((r) => setTimeout(r, 25));
      continue;
    }
    await handler({
      workId: claim.workId,
      workType: claim.workType,
      workVersion: claim.workVersion,
      payload: claim.payload,
      attempt: claim.attempt,
      maxAttempts: claim.maxAttempts,
      signal: new AbortController().signal,
    });
    await deps.queue.complete(claim.workId, claim.leaseToken, claim.leaseOwner);
    return;
  }
  throw new Error(`driveCanaryWorkflow: canary step work for ${workflowId} never became claimable`);
}
