/**
 * @fileoverview W11-N — PostgreSQL delivery queue over `notification_deliveries` (the Notifications DB only).
 *
 * COPIED pattern (D-W11-10) from `services/progress-api/src/work/postgres-work-queue.ts`:
 * - **claim**: one SHORT transaction (bounded `statement_timeout` / `lock_timeout`), `FOR UPDATE SKIP LOCKED`, a
 *   bounded batch, oldest due first. The claim counts the attempt (`attempts + 1`), sets a fresh `lease_token` and
 *   moves `next_attempt_at` to the lease expiry (database time), so no other worker can claim the row while the
 *   adapter runs, and a crashed worker's claim becomes due again after the lease;
 * - **the adapter call happens OUTSIDE any transaction** (the worker does it between claim and settle);
 * - **settle** (`markSent` / `markFailed`) is a compare-and-set on `lease_token`: a stale worker whose lease was
 *   reclaimed changes nothing;
 * - **bounded retry**: a failure below the attempt budget → `failed` with an exponential, capped backoff; the failure
 *   that exhausts it → `dead` plus one `notification_dead_letters` row, in ONE transaction. DLQ rows are never
 *   auto-retried.
 * - **the budget also binds a reclaim**: every claim counts an attempt (the provider may have been called before a
 *   crash or a send that outlived its lease), so the claim never hands out a delivery that has used its budget
 *   (`attempts < maxAttempts`), and {@link PostgresDeliveryQueue.deadLetterExhausted} moves such a due delivery (its
 *   last lease expired without a settled outcome) to `dead` + one DLQ row in one transaction. The adapter is therefore
 *   called at most `maxAttempts` times per delivery, and no delivery stays due forever.
 *
 * A delivery outcome never touches `notification_records`.
 */

import type postgres from "postgres";
import type { NotificationKind, NotificationSourceContext } from "@kpss/contracts";
import {
  clampBatchSize,
  clampLeaseMs,
  clampMaxAttempts,
  clampRetryPolicy,
  computeRetryDelayMs,
  sanitizeDeliveryError,
  type RetryPolicy,
} from "./delivery-policy.js";
import type { ChannelMessage, NotificationChannel } from "./types.js";

/** Transaction-local safety limits for the short claim transaction (M9.3 / M9.4 convention). */
const CLAIM_SQL = { STATEMENT_TIMEOUT_MS: 5_000, LOCK_TIMEOUT_MS: 2_000 } as const;

export interface DeliveryClaim {
  deliveryId: string;
  leaseToken: string;
  idempotencyKey: string;
  /** 1-based number of THIS attempt (already counted by the claim). */
  attempt: number;
  message: ChannelMessage;
}

export interface ClaimOptions {
  channels: readonly NotificationChannel[];
  batchSize?: number;
  leaseMs?: number;
  /** The attempt budget (clamped; default 5). A delivery that has used it is never claimed again. */
  maxAttempts?: number;
}

export interface DeadLetterExhaustedOptions {
  channels: readonly NotificationChannel[];
  batchSize?: number;
  /** The attempt budget (clamped; default 5). */
  maxAttempts?: number;
}

/** `last_error` / DLQ reason for a delivery whose last lease expired without a settled outcome at the budget. */
export const LEASE_EXPIRED_AT_BUDGET_REASON =
  "attempt budget exhausted: the last attempt's lease expired without a settled outcome (worker crash or a send that outlived its lease)";

export type SettleOutcome =
  | { status: "sent" }
  | { status: "failed"; attempts: number; retryInMs: number }
  | { status: "dead"; attempts: number }
  /** The lease was lost (expired and reclaimed, or already settled): nothing changed. */
  | { status: "lease_lost" };

export interface DeliveryQueue {
  /** Moves due deliveries that have used their attempt budget to `dead` + DLQ (one transaction); returns how many. */
  deadLetterExhausted(options: DeadLetterExhaustedOptions): Promise<number>;
  claim(options: ClaimOptions): Promise<DeliveryClaim[]>;
  markSent(claim: DeliveryClaim): Promise<SettleOutcome>;
  markFailed(claim: DeliveryClaim, error: unknown, policy: { maxAttempts: number; retry?: Partial<RetryPolicy> }): Promise<SettleOutcome>;
}

function parseParams(raw: unknown): Record<string, string> {
  const value = typeof raw === "string" ? (JSON.parse(raw) as unknown) : raw;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

interface ClaimRow {
  id: string;
  lease_token: string;
  idempotency_key: string;
  attempts: number;
  channel: string;
  record_id: string;
  recipient_user_id: string;
  kind: string;
  source_context: string;
  source_key: string;
  params: unknown;
}

export class PostgresDeliveryQueue implements DeliveryQueue {
  constructor(private readonly sql: postgres.Sql) {}

  async deadLetterExhausted(options: DeadLetterExhaustedOptions): Promise<number> {
    const channels = [...new Set(options.channels)];
    if (channels.length === 0) return 0;
    const batch = clampBatchSize(options.batchSize);
    const maxAttempts = clampMaxAttempts(options.maxAttempts);

    const rows = (await this.sql.begin(async (tx) => {
      await tx`
        SELECT set_config('statement_timeout', ${String(CLAIM_SQL.STATEMENT_TIMEOUT_MS)}, true),
               set_config('lock_timeout', ${String(CLAIM_SQL.LOCK_TIMEOUT_MS)}, true)
      `;
      return tx<{ delivery_id: string }[]>`
        WITH exhausted AS (
          SELECT id
          FROM notification_deliveries
          WHERE status IN ('pending', 'failed')
            AND next_attempt_at <= now()
            AND attempts >= ${maxAttempts}
            AND channel = ANY(${channels}::text[])
          ORDER BY next_attempt_at, id
          FOR UPDATE SKIP LOCKED
          LIMIT ${batch}
        ),
        dead AS (
          UPDATE notification_deliveries d
          SET status = 'dead', lease_token = NULL, last_error = ${LEASE_EXPIRED_AT_BUDGET_REASON}, updated_at = now()
          FROM exhausted e
          WHERE d.id = e.id
          RETURNING d.id, d.record_id, d.channel, d.idempotency_key, d.attempts
        )
        INSERT INTO notification_dead_letters (delivery_id, reason, payload)
        SELECT dead.id, ${LEASE_EXPIRED_AT_BUDGET_REASON},
               jsonb_build_object(
                 'deliveryId', dead.id, 'recordId', dead.record_id, 'channel', dead.channel,
                 'idempotencyKey', dead.idempotency_key, 'attempts', dead.attempts, 'kind', r.kind,
                 'sourceContext', r.source_context, 'sourceKey', r.source_key
               )
        FROM dead
        JOIN notification_records r ON r.id = dead.record_id
        ON CONFLICT (delivery_id) DO NOTHING
        RETURNING delivery_id
      `;
    })) as { delivery_id: string }[];
    return rows.length;
  }

  async claim(options: ClaimOptions): Promise<DeliveryClaim[]> {
    const channels = [...new Set(options.channels)];
    if (channels.length === 0) return [];
    const batch = clampBatchSize(options.batchSize);
    const leaseSecs = clampLeaseMs(options.leaseMs) / 1000;
    const maxAttempts = clampMaxAttempts(options.maxAttempts);

    const rows = (await this.sql.begin(async (tx) => {
      await tx`
        SELECT set_config('statement_timeout', ${String(CLAIM_SQL.STATEMENT_TIMEOUT_MS)}, true),
               set_config('lock_timeout', ${String(CLAIM_SQL.LOCK_TIMEOUT_MS)}, true)
      `;
      return tx<ClaimRow[]>`
        WITH due AS (
          SELECT id
          FROM notification_deliveries
          WHERE status IN ('pending', 'failed')
            AND next_attempt_at <= now()
            AND attempts < ${maxAttempts}
            AND channel = ANY(${channels}::text[])
          ORDER BY next_attempt_at, id
          FOR UPDATE SKIP LOCKED
          LIMIT ${batch}
        )
        UPDATE notification_deliveries d
        SET attempts = d.attempts + 1,
            lease_token = gen_random_uuid(),
            next_attempt_at = now() + make_interval(secs => ${leaseSecs}),
            updated_at = now()
        FROM due, notification_records r
        WHERE d.id = due.id AND r.id = d.record_id
        RETURNING d.id, d.lease_token, d.idempotency_key, d.attempts, d.channel, d.record_id,
                  r.recipient_user_id, r.kind, r.source_context, r.source_key, r.params
      `;
    })) as ClaimRow[];

    return rows
      .map(
        (r): DeliveryClaim => ({
          deliveryId: String(r.id),
          leaseToken: String(r.lease_token),
          idempotencyKey: String(r.idempotency_key),
          attempt: Number(r.attempts),
          message: {
            recordId: String(r.record_id),
            deliveryId: String(r.id),
            channel: r.channel as NotificationChannel,
            recipientUserId: String(r.recipient_user_id),
            kind: r.kind as NotificationKind,
            sourceContext: r.source_context as NotificationSourceContext,
            sourceKey: String(r.source_key),
            params: parseParams(r.params),
            attempt: Number(r.attempts),
          },
        })
      )
      .sort((a, b) => (a.deliveryId < b.deliveryId ? -1 : a.deliveryId > b.deliveryId ? 1 : 0));
  }

  async markSent(claim: DeliveryClaim): Promise<SettleOutcome> {
    const updated = await this.sql`
      UPDATE notification_deliveries
      SET status = 'sent', lease_token = NULL, last_error = NULL, updated_at = now()
      WHERE id = ${claim.deliveryId}::uuid AND lease_token = ${claim.leaseToken}::uuid
        AND status IN ('pending', 'failed')
      RETURNING id
    `;
    return updated.length === 1 ? { status: "sent" } : { status: "lease_lost" };
  }

  async markFailed(
    claim: DeliveryClaim,
    error: unknown,
    policy: { maxAttempts: number; retry?: Partial<RetryPolicy> }
  ): Promise<SettleOutcome> {
    const maxAttempts = clampMaxAttempts(policy.maxAttempts);
    const retry = clampRetryPolicy(policy.retry);
    const lastError = sanitizeDeliveryError(error);

    return (await this.sql.begin(async (tx) => {
      const [current] = await tx<{ attempts: number }[]>`
        SELECT attempts
        FROM notification_deliveries
        WHERE id = ${claim.deliveryId}::uuid AND lease_token = ${claim.leaseToken}::uuid
          AND status IN ('pending', 'failed')
        FOR UPDATE
      `;
      if (!current) return { status: "lease_lost" } as SettleOutcome;
      const attempts = Number(current.attempts);

      if (attempts >= maxAttempts) {
        await tx`
          UPDATE notification_deliveries
          SET status = 'dead', lease_token = NULL, last_error = ${lastError}, updated_at = now()
          WHERE id = ${claim.deliveryId}::uuid
        `;
        const payload = {
          deliveryId: claim.deliveryId,
          recordId: claim.message.recordId,
          channel: claim.message.channel,
          idempotencyKey: claim.idempotencyKey,
          attempts,
          kind: claim.message.kind,
          sourceContext: claim.message.sourceContext,
          sourceKey: claim.message.sourceKey,
        };
        await tx`
          INSERT INTO notification_dead_letters (delivery_id, reason, payload)
          VALUES (${claim.deliveryId}::uuid, ${lastError}, ${tx.json(payload)})
          ON CONFLICT (delivery_id) DO NOTHING
        `;
        return { status: "dead", attempts } as SettleOutcome;
      }

      const retryInMs = computeRetryDelayMs(attempts, retry);
      await tx`
        UPDATE notification_deliveries
        SET status = 'failed', lease_token = NULL, last_error = ${lastError},
            next_attempt_at = now() + make_interval(secs => ${retryInMs / 1000}), updated_at = now()
        WHERE id = ${claim.deliveryId}::uuid
      `;
      return { status: "failed", attempts, retryInMs } as SettleOutcome;
    })) as SettleOutcome;
  }
}
