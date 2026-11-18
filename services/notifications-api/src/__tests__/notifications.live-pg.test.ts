/**
 * W11-N live PostgreSQL 17 tests (WAVE11_EXECUTION_BRIEF §4 "W11-N", §3.1 item 7). Never PGlite.
 *
 *   W11_LIVE_PG_REQUIRED=1 W11_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run services/notifications-api/src/__tests__/notifications.live-pg.test.ts
 *
 * - (1) the same envelope recorded twice → 1 record, 2 deliveries (one per channel), second call ALREADY_RECORDED;
 *   the same eventId with different content fails closed;
 * - (2) channel always failing → after exactly 5 attempts `dead`, 1 DLQ row, the record is untouched;
 * - (3) fails twice then succeeds → `sent`, attempts 3, identical idempotency key on all 3 calls;
 * - (4) 2 workers claim concurrently → every delivery is sent exactly once (adapter spy count = deliveries). The two
 *   workers run in lockstep (`Promise.all` of their passes), so their claim transactions overlap, and a separate
 *   claim race fires simultaneous claims round after round: without `FOR UPDATE SKIP LOCKED` both fail;
 * - only the configured enabled channels get a delivery, and a worker on that configuration leaves nothing pending;
 * - a lease that expires at the attempt budget is dead-lettered, never sent again;
 * - (5) an invalid envelope (kind `mention`) is rejected and nothing is written;
 * - the numbered migration is idempotent (twice, and concurrently) and the caller's rollback removes the record and
 *   its deliveries (the consumer-cursor seam W11-R relies on).
 *
 * With `W11_LIVE_PG_REQUIRED` unset the describe is SKIPPED, and that skip is evidence of nothing.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runNotificationsMigrations } from "../db/migrate.js";
import {
  InvalidNotificationEnvelopeError,
  NotificationRecordConflictError,
  recordNotification,
  recordNotificationInTransaction,
} from "../domain/record-notification.js";
import { PostgresDeliveryQueue } from "../domain/delivery-queue.js";
import { DeliveryWorker } from "../worker/delivery-worker.js";
import { createMockEmailChannel } from "../channels/mock-email.js";
import { createMockPushChannel } from "../channels/mock-push.js";
import { makeNotificationEnvelope } from "./support/envelopes.js";
import { parseEnabledChannels, resolveNotificationsConfig } from "../app-config.js";
import { LEASE_EXPIRED_AT_BUDGET_REASON } from "../domain/delivery-queue.js";
import { NOTIFICATION_CHANNELS } from "../domain/types.js";
import {
  W11_LIVE_PG_REQUIRED,
  createNotificationsScratchDatabase,
  type NotificationsScratchDatabase,
} from "./support/w11-live-pg.js";

/** Every v1 channel enabled (the default `NOTIFICATIONS_CHANNELS`). */
const ALL = { channels: NOTIFICATION_CHANNELS };

/** Retry delays of 1 ms so a test can drive the whole retry budget; the lease stays long (no reclaim mid-send). */
const FAST_RETRY = { baseMs: 1, maxMs: 1, factor: 1 };

async function drain(worker: DeliveryWorker, maxPasses = 200): Promise<void> {
  let idle = 0;
  for (let i = 0; i < maxPasses; i++) {
    const r = await worker.runOnce();
    if (r.claimed === 0) {
      idle += 1;
      if (idle >= 3) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    } else {
      idle = 0;
    }
  }
  throw new Error("worker did not drain");
}

describe.skipIf(!W11_LIVE_PG_REQUIRED)("W11-N notifications on live PostgreSQL 17", () => {
  let db: NotificationsScratchDatabase;

  beforeAll(async () => {
    db = await createNotificationsScratchDatabase();
  }, 60_000);

  afterAll(async () => {
    await db?.drop();
  });

  async function counts(recordId?: string) {
    const [r] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM notification_records`;
    const [d] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM notification_deliveries`;
    const [l] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM notification_dead_letters`;
    const forRecord = recordId
      ? await db.sql<{ channel: string; status: string; attempts: number; idempotency_key: string }[]>`
          SELECT channel, status, attempts, idempotency_key FROM notification_deliveries
          WHERE record_id = ${recordId}::uuid ORDER BY channel`
      : [];
    return { records: r!.n, deliveries: d!.n, deadLetters: l!.n, forRecord };
  }

  it("migration is idempotent: re-run twice and concurrently is a no-op", async () => {
    await runNotificationsMigrations(db.sql);
    await Promise.all([runNotificationsMigrations(db.sql), runNotificationsMigrations(db.sql)]);
    const tables = await db.sql<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name LIKE 'notification%' ORDER BY table_name`;
    expect(tables.map((t) => t.table_name)).toEqual([
      "notification_dead_letters",
      "notification_deliveries",
      "notification_records",
    ]);
  });

  it("(1) the same envelope recorded twice → 1 record, 2 deliveries; conflicting content fails closed", async () => {
    const before = await counts();
    const envelope = makeNotificationEnvelope({ kind: "social.follow", params: {} });
    const first = await recordNotificationInTransaction(db.sql, envelope, ALL);
    const second = await recordNotificationInTransaction(db.sql, envelope, ALL);
    expect(first.status).toBe("RECORDED");
    expect(first.deliveries.map((d) => d.channel).sort()).toEqual(["mock-email", "mock-push"]);
    expect(second).toEqual({ status: "ALREADY_RECORDED", recordId: first.recordId, deliveries: [] });

    const after = await counts(first.recordId);
    expect(after.records - before.records).toBe(1);
    expect(after.deliveries - before.deliveries).toBe(2);
    expect(after.forRecord).toEqual([
      { channel: "mock-email", status: "pending", attempts: 0, idempotency_key: `${first.recordId}:mock-email` },
      { channel: "mock-push", status: "pending", attempts: 0, idempotency_key: `${first.recordId}:mock-push` },
    ]);

    const conflicting = { ...envelope, payload: { ...envelope.payload, params: { actorUserId: "x" } } };
    await expect(recordNotificationInTransaction(db.sql, conflicting, ALL)).rejects.toBeInstanceOf(
      NotificationRecordConflictError
    );
    const final = await counts();
    expect(final.records).toBe(after.records);
    expect(final.deliveries).toBe(after.deliveries);
  });

  it("(1b) concurrent records of the same envelope → still exactly 1 record and 2 deliveries", async () => {
    const envelope = makeNotificationEnvelope({ kind: "social.like" });
    const results = await Promise.all(
      Array.from({ length: 8 }, () => recordNotificationInTransaction(db.sql, envelope, ALL))
    );
    expect(results.filter((r) => r.status === "RECORDED")).toHaveLength(1);
    const ids = new Set(results.map((r) => r.recordId));
    expect(ids.size).toBe(1);
    const [{ n }] = await db.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM notification_deliveries WHERE record_id = ${[...ids][0]!}::uuid`;
    expect(n).toBe(2);
  });

  it("the caller's rollback removes the record and its deliveries (one transaction)", async () => {
    const envelope = makeNotificationEnvelope();
    await expect(
      db.sql.begin(async (tx) => {
        await recordNotification(tx, envelope, ALL);
        throw new Error("injected failure after recordNotification (e.g. cursor advance)");
      })
    ).rejects.toThrow(/injected failure/);
    const [{ n }] = await db.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM notification_records WHERE source_event_id = ${envelope.eventId}::uuid`;
    expect(n).toBe(0);
    const again = await recordNotificationInTransaction(db.sql, envelope, ALL);
    expect(again.status).toBe("RECORDED");
  });

  it("(5) kind mention is rejected and nothing is written", async () => {
    const before = await counts();
    await expect(
      recordNotificationInTransaction(db.sql, makeNotificationEnvelope({ kind: "mention" }), ALL)
    ).rejects.toBeInstanceOf(InvalidNotificationEnvelopeError);
    await expect(
      db.sql.begin((tx) => recordNotification(tx, makeNotificationEnvelope({ kind: "mention" }), ALL))
    ).rejects.toBeInstanceOf(InvalidNotificationEnvelopeError);
    expect(await counts()).toEqual(before);
  });

  describe("delivery worker", () => {
    async function freshDatabase(): Promise<NotificationsScratchDatabase> {
      return createNotificationsScratchDatabase("w11n_worker");
    }

    it("(2) always failing → dead after exactly 5 attempts, 1 DLQ row, record intact; push is sent", async () => {
      const wdb = await freshDatabase();
      try {
        const recorded = await recordNotificationInTransaction(wdb.sql, makeNotificationEnvelope(), ALL);
        const [recordBefore] = await wdb.sql`SELECT * FROM notification_records WHERE id = ${recorded.recordId}::uuid`;
        const email = createMockEmailChannel("always");
        const push = createMockPushChannel();
        const worker = new DeliveryWorker({
          queue: new PostgresDeliveryQueue(wdb.sql),
          adapters: [push, email],
          maxAttempts: 5,
          retryPolicy: FAST_RETRY,
        });
        await drain(worker);

        const deliveries = await wdb.sql<{ channel: string; status: string; attempts: number; last_error: string | null }[]>`
          SELECT channel, status, attempts, last_error FROM notification_deliveries ORDER BY channel`;
        expect(deliveries.map(({ channel, status, attempts }) => ({ channel, status, attempts }))).toEqual([
          { channel: "mock-email", status: "dead", attempts: 5 },
          { channel: "mock-push", status: "sent", attempts: 1 },
        ]);
        expect(deliveries[0]!.last_error).toMatch(/mock failure/);
        expect(email.calls).toHaveLength(5);

        const dlq = await wdb.sql<{ reason: string; payload: { attempts: number; channel: string } }[]>`
          SELECT reason, payload FROM notification_dead_letters`;
        expect(dlq).toHaveLength(1);
        expect(dlq[0]!.payload).toMatchObject({ attempts: 5, channel: "mock-email" });

        const [recordAfter] = await wdb.sql`SELECT * FROM notification_records WHERE id = ${recorded.recordId}::uuid`;
        expect(recordAfter).toEqual(recordBefore);

        // DLQ is never auto-retried.
        expect((await worker.runOnce()).claimed).toBe(0);
      } finally {
        await wdb.drop();
      }
    });

    it("(3) fails twice then succeeds → sent, attempts 3, the same idempotency key on all 3 calls", async () => {
      const wdb = await freshDatabase();
      try {
        const recorded = await recordNotificationInTransaction(wdb.sql, makeNotificationEnvelope(), {
          channels: ["mock-push"],
        });
        const push = createMockPushChannel({ failFirst: 2 });
        const worker = new DeliveryWorker({
          queue: new PostgresDeliveryQueue(wdb.sql),
          adapters: [push],
          retryPolicy: FAST_RETRY,
        });
        await drain(worker);
        const [row] = await wdb.sql<{ status: string; attempts: number; last_error: string | null }[]>`
          SELECT status, attempts, last_error FROM notification_deliveries`;
        expect(row).toEqual({ status: "sent", attempts: 3, last_error: null });
        expect(push.calls.map((c) => c.outcome)).toEqual(["failed", "failed", "accepted"]);
        expect(push.calls.map((c) => c.idempotencyKey)).toEqual(Array(3).fill(`${recorded.recordId}:mock-push`));
        expect(push.calls.map((c) => c.message.attempt)).toEqual([1, 2, 3]);
      } finally {
        await wdb.drop();
      }
    });

    it("a failed attempt waits for its backoff (not claimable before next_attempt_at)", async () => {
      const wdb = await freshDatabase();
      try {
        await recordNotificationInTransaction(wdb.sql, makeNotificationEnvelope(), { channels: ["mock-email"] });
        const worker = new DeliveryWorker({
          queue: new PostgresDeliveryQueue(wdb.sql),
          adapters: [createMockEmailChannel("always")],
          retryPolicy: { baseMs: 60_000, maxMs: 60_000, factor: 1 },
        });
        expect(await worker.runOnce()).toMatchObject({ claimed: 1, retried: 1 });
        expect((await worker.runOnce()).claimed).toBe(0);
        const [row] = await wdb.sql<{ status: string; attempts: number; due_in: number }[]>`
          SELECT status, attempts, EXTRACT(EPOCH FROM (next_attempt_at - now()))::float8 AS due_in
          FROM notification_deliveries`;
        expect(row!.status).toBe("failed");
        expect(row!.attempts).toBe(1);
        expect(row!.due_in).toBeGreaterThan(50);
      } finally {
        await wdb.drop();
      }
    });

    it("(4) two workers claiming concurrently send every delivery exactly once", async () => {
      const wdb = await freshDatabase();
      try {
        const N = 40;
        for (let i = 0; i < N; i++) {
          await recordNotificationInTransaction(wdb.sql, makeNotificationEnvelope(), ALL);
        }
        const pushA = createMockPushChannel();
        const emailA = createMockEmailChannel();
        const pushB = createMockPushChannel();
        const emailB = createMockEmailChannel();
        const workerA = new DeliveryWorker({
          queue: new PostgresDeliveryQueue(wdb.sql),
          adapters: [pushA, emailA],
          batchSize: 7,
          workerId: "A",
        });
        const workerB = new DeliveryWorker({
          queue: new PostgresDeliveryQueue(wdb.sql),
          adapters: [pushB, emailB],
          batchSize: 7,
          workerId: "B",
        });
        // Lockstep: both workers start every pass together, so their claim transactions run at the same time.
        let rounds = 0;
        for (;;) {
          const [a, b] = await Promise.all([workerA.runOnce(), workerB.runOnce()]);
          rounds += 1;
          if (a.claimed === 0 && b.claimed === 0) break;
          if (rounds > 100) throw new Error("workers did not drain");
        }

        const calls = [...pushA.calls, ...emailA.calls, ...pushB.calls, ...emailB.calls];
        const [{ n: deliveries }] = await wdb.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM notification_deliveries`;
        expect(deliveries).toBe(2 * N);
        expect(calls).toHaveLength(deliveries);
        expect(new Set(calls.map((c) => c.idempotencyKey)).size).toBe(deliveries);
        const statuses = await wdb.sql<{ status: string; attempts: number; n: number }[]>`
          SELECT status, attempts, count(*)::int AS n FROM notification_deliveries GROUP BY status, attempts`;
        expect(statuses).toEqual([{ status: "sent", attempts: 1, n: 2 * N }]);
        // Both workers took part in the same rounds (each pass claims at most 7 of the 80).
        expect(pushA.calls.length + emailA.calls.length).toBeGreaterThan(0);
        expect(pushB.calls.length + emailB.calls.length).toBeGreaterThan(0);
      } finally {
        await wdb.drop();
      }
    }, 60_000);

    it("(4b) simultaneous claims never hand out the same delivery twice (FOR UPDATE SKIP LOCKED)", async () => {
      const wdb = await freshDatabase();
      try {
        for (let i = 0; i < 40; i++) {
          await recordNotificationInTransaction(wdb.sql, makeNotificationEnvelope(), ALL);
        }
        const queues = [0, 1, 2, 3].map(() => new PostgresDeliveryQueue(wdb.sql));
        let duplicates = 0;
        for (let round = 0; round < 20; round++) {
          await wdb.sql`
            UPDATE notification_deliveries
            SET status = 'pending', attempts = 0, lease_token = NULL, next_attempt_at = now() - interval '1 second'`;
          const results = await Promise.all(
            queues.map((q) => q.claim({ channels: NOTIFICATION_CHANNELS, batchSize: 100 }))
          );
          const ids = results.flat().map((c) => c.deliveryId);
          duplicates += ids.length - new Set(ids).size;
          // Every due delivery was claimed by exactly one of the simultaneous claims.
          expect(new Set(ids).size).toBe(80);
        }
        expect(duplicates).toBe(0);
      } finally {
        await wdb.drop();
      }
    }, 60_000);

    it("only the configured enabled channels get a delivery; the worker on that configuration leaves nothing pending", async () => {
      const wdb = await freshDatabase();
      try {
        const config = resolveNotificationsConfig({ enabledChannels: parseEnabledChannels("mock-email") });
        const recorded = await recordNotificationInTransaction(wdb.sql, makeNotificationEnvelope(), {
          channels: config.enabledChannels,
        });
        expect(recorded.deliveries.map((d) => d.channel)).toEqual(["mock-email"]);
        const enabled = new Set(config.enabledChannels);
        const adapters = [createMockPushChannel(), createMockEmailChannel()].filter((a) => enabled.has(a.channel));
        const worker = new DeliveryWorker({ queue: new PostgresDeliveryQueue(wdb.sql), adapters });
        await drain(worker);
        const rows = await wdb.sql<{ channel: string; status: string }[]>`
          SELECT channel, status FROM notification_deliveries ORDER BY channel`;
        expect(rows).toEqual([{ channel: "mock-email", status: "sent" }]);
      } finally {
        await wdb.drop();
      }
    });

    it("a lease that expires at the attempt budget is dead-lettered (1 DLQ row), never claimed or sent again", async () => {
      const wdb = await freshDatabase();
      try {
        const recorded = await recordNotificationInTransaction(wdb.sql, makeNotificationEnvelope(), {
          channels: ["mock-push"],
        });
        const queue = new PostgresDeliveryQueue(wdb.sql);
        const expire = () => wdb.sql`UPDATE notification_deliveries SET next_attempt_at = now() - interval '1 second'`;
        // Two attempts whose leases expire without a settled outcome (a hung send / a crashed worker).
        const [first] = await queue.claim({ channels: ["mock-push"], maxAttempts: 2, leaseMs: 1_000 });
        await expire();
        const [second] = await queue.claim({ channels: ["mock-push"], maxAttempts: 2, leaseMs: 1_000 });
        expect([first?.attempt, second?.attempt]).toEqual([1, 2]);
        await expire();
        expect(await queue.claim({ channels: ["mock-push"], maxAttempts: 2 })).toEqual([]);

        const push = createMockPushChannel();
        const worker = new DeliveryWorker({ queue, adapters: [push], maxAttempts: 2 });
        expect(await worker.runOnce()).toEqual({ claimed: 0, sent: 0, retried: 0, dead: 1, leaseLost: 0 });
        expect(push.calls).toHaveLength(0);

        const [row] = await wdb.sql<{ status: string; attempts: number; last_error: string; lease_token: string | null }[]>`
          SELECT status, attempts, last_error, lease_token FROM notification_deliveries`;
        expect(row).toEqual({ status: "dead", attempts: 2, last_error: LEASE_EXPIRED_AT_BUDGET_REASON, lease_token: null });
        const dlq = await wdb.sql<{ reason: string; payload: Record<string, unknown> }[]>`
          SELECT reason, payload FROM notification_dead_letters`;
        expect(dlq).toHaveLength(1);
        expect(dlq[0]!.reason).toBe(LEASE_EXPIRED_AT_BUDGET_REASON);
        expect(dlq[0]!.payload).toMatchObject({
          recordId: recorded.recordId,
          channel: "mock-push",
          idempotencyKey: `${recorded.recordId}:mock-push`,
          attempts: 2,
        });
        // The stale holders of either expired lease cannot settle a dead delivery, and nothing is due any more.
        expect(await queue.markSent(second!)).toEqual({ status: "lease_lost" });
        expect(await queue.markFailed(first!, new Error("late"), { maxAttempts: 2 })).toEqual({ status: "lease_lost" });
        expect(await worker.runOnce()).toEqual({ claimed: 0, sent: 0, retried: 0, dead: 0, leaseLost: 0 });
        expect(await wdb.sql`SELECT 1 FROM notification_dead_letters`).toHaveLength(1);
      } finally {
        await wdb.drop();
      }
    });

    it("a stale worker whose lease was reclaimed cannot settle the delivery (lease_token fence)", async () => {
      const wdb = await freshDatabase();
      try {
        await recordNotificationInTransaction(wdb.sql, makeNotificationEnvelope(), { channels: ["mock-push"] });
        const queue = new PostgresDeliveryQueue(wdb.sql);
        const [stale] = await queue.claim({ channels: ["mock-push"], leaseMs: 1_000 });
        expect(stale).toBeDefined();
        // Expire the lease (database time) and let a second worker reclaim it.
        await wdb.sql`UPDATE notification_deliveries SET next_attempt_at = now() - interval '1 second'`;
        const [fresh] = await queue.claim({ channels: ["mock-push"] });
        expect(fresh!.leaseToken).not.toBe(stale!.leaseToken);
        expect(fresh!.attempt).toBe(2);
        expect(await queue.markSent(stale!)).toEqual({ status: "lease_lost" });
        expect(await queue.markFailed(stale!, new Error("late"), { maxAttempts: 5 })).toEqual({ status: "lease_lost" });
        expect(await queue.markSent(fresh!)).toEqual({ status: "sent" });
      } finally {
        await wdb.drop();
      }
    });
  });
});
