/**
 * W11-N worker tests, default lane (WAVE11_EXECUTION_BRIEF §4 "W11-N"):
 * - (6) the worker flag unset → `startDeliveryWorker` never asks for a DB client and no claim query is executed;
 *   enabled without a database URL → fail closed;
 * - the worker loop's retry/DLQ decisions against an in-memory queue double with the SAME settle semantics the Postgres
 *   queue implements (the authoritative proofs of tests (2)–(4) run against PostgreSQL 17 in
 *   `notifications.live-pg.test.ts`);
 * - the copied §M9.4 bounded policy (clamps, capped exponential backoff, secret-safe error text);
 * - the mock channels' injectable failure modes.
 */

import { describe, expect, it } from "vitest";
import { resolveNotificationsConfig } from "../app-config.js";
import { createMockEmailChannel } from "../channels/mock-email.js";
import { createMockPushChannel } from "../channels/mock-push.js";
import {
  DEFAULT_RETRY_POLICY,
  clampMaxAttempts,
  computeRetryDelayMs,
  sanitizeDeliveryError,
} from "../domain/delivery-policy.js";
import type {
  ClaimOptions,
  DeadLetterExhaustedOptions,
  DeliveryClaim,
  DeliveryQueue,
  SettleOutcome,
} from "../domain/delivery-queue.js";
import type { NotificationChannel } from "../domain/types.js";
import { DeliveryWorker, startDeliveryWorker } from "../worker/delivery-worker.js";
import { createSpySql } from "./support/spy-sql.js";

/** In-memory double of `notification_deliveries` with the Postgres queue's claim / settle rules (time is ignored). */
class InMemoryDeliveryQueue implements DeliveryQueue {
  readonly rows = new Map<
    string,
    { channel: NotificationChannel; status: string; attempts: number; leaseToken: string | null; key: string }
  >();
  readonly deadLetters: string[] = [];
  private seq = 0;

  add(recordId: string, channel: NotificationChannel): string {
    const id = `d${++this.seq}`;
    this.rows.set(id, { channel, status: "pending", attempts: 0, leaseToken: null, key: `${recordId}:${channel}` });
    return id;
  }

  /** Simulates a lease that expires without a settled outcome (crashed worker / send that outlived the lease). */
  expireLease(id: string): void {
    this.rows.get(id)!.leaseToken = null;
  }

  async deadLetterExhausted(options: DeadLetterExhaustedOptions): Promise<number> {
    const max = clampMaxAttempts(options.maxAttempts);
    let n = 0;
    for (const [id, row] of this.rows) {
      if (
        (row.status === "pending" || row.status === "failed") &&
        row.leaseToken === null &&
        row.attempts >= max &&
        options.channels.includes(row.channel)
      ) {
        row.status = "dead";
        this.deadLetters.push(id);
        n += 1;
      }
    }
    return n;
  }

  async claim(options: ClaimOptions): Promise<DeliveryClaim[]> {
    const out: DeliveryClaim[] = [];
    const max = clampMaxAttempts(options.maxAttempts);
    for (const [id, row] of this.rows) {
      if (
        (row.status === "pending" || row.status === "failed") &&
        row.leaseToken === null &&
        row.attempts < max &&
        options.channels.includes(row.channel)
      ) {
        row.attempts += 1;
        row.leaseToken = `t${++this.seq}`;
        out.push({
          deliveryId: id,
          leaseToken: row.leaseToken,
          idempotencyKey: row.key,
          attempt: row.attempts,
          message: {
            recordId: row.key.split(":")[0]!,
            deliveryId: id,
            channel: row.channel,
            recipientUserId: "00000000-0000-4000-8000-000000000001",
            kind: "social.comment",
            sourceContext: "social",
            sourceKey: "social.comment:k",
            params: {},
            attempt: row.attempts,
          },
        });
      }
    }
    return out;
  }

  async markSent(claim: DeliveryClaim): Promise<SettleOutcome> {
    const row = this.rows.get(claim.deliveryId)!;
    if (row.leaseToken !== claim.leaseToken) return { status: "lease_lost" };
    row.status = "sent";
    row.leaseToken = null;
    return { status: "sent" };
  }

  async markFailed(claim: DeliveryClaim, _e: unknown, policy: { maxAttempts: number }): Promise<SettleOutcome> {
    const row = this.rows.get(claim.deliveryId)!;
    if (row.leaseToken !== claim.leaseToken) return { status: "lease_lost" };
    row.leaseToken = null;
    if (row.attempts >= clampMaxAttempts(policy.maxAttempts)) {
      row.status = "dead";
      this.deadLetters.push(claim.deliveryId);
      return { status: "dead", attempts: row.attempts };
    }
    row.status = "failed";
    return { status: "failed", attempts: row.attempts, retryInMs: 1 };
  }
}

async function drain(worker: DeliveryWorker, maxPasses = 50): Promise<void> {
  for (let i = 0; i < maxPasses; i++) {
    if ((await worker.runOnce()).claimed === 0) return;
  }
  throw new Error("worker did not drain");
}

describe("W11-N delivery worker flag (test 6: off by default)", () => {
  it("the default configuration has the worker disabled", () => {
    expect(resolveNotificationsConfig().deliveryWorkerEnabled).toBe(false);
  });

  it("flag unset → not started, no DB client requested, no claim query executed", () => {
    const spy = createSpySql();
    let getSqlCalls = 0;
    const result = startDeliveryWorker(
      resolveNotificationsConfig({ databaseUrl: "postgres://unused.invalid/notifications" }),
      {
        getSql: () => {
          getSqlCalls += 1;
          return spy.sql;
        },
        adapters: [createMockPushChannel(), createMockEmailChannel()],
      }
    );
    expect(result).toEqual({ started: false, reason: "disabled" });
    expect(getSqlCalls).toBe(0);
    expect(spy.calls).toEqual([]);
  });

  it("flag set without a database URL → fail closed (throws), no DB client requested", () => {
    let getSqlCalls = 0;
    expect(() =>
      startDeliveryWorker(resolveNotificationsConfig({ deliveryWorkerEnabled: true, databaseUrl: undefined }), {
        getSql: () => {
          getSqlCalls += 1;
          return createSpySql().sql;
        },
        adapters: [createMockPushChannel()],
      })
    ).toThrow(/fail closed/);
    expect(getSqlCalls).toBe(0);
  });

  it("flag set → started; the loop claims through the injected client; stop() ends it", async () => {
    const spy = createSpySql();
    const result = startDeliveryWorker(
      resolveNotificationsConfig({
        deliveryWorkerEnabled: true,
        databaseUrl: "postgres://unused.invalid/notifications",
        worker: { pollIntervalMs: 5, batchSize: 10, leaseMs: 30_000, maxAttempts: 5 },
      }),
      { getSql: () => spy.sql, adapters: [createMockPushChannel(), createMockEmailChannel()] }
    );
    expect(result.started).toBe(true);
    await new Promise((r) => setTimeout(r, 30));
    if (result.started) await result.worker.stop();
    expect(spy.calls).toContain("begin");
    expect(spy.calls.some((q) => q.includes("FOR UPDATE SKIP LOCKED"))).toBe(true);
  });
});

describe("W11-N delivery worker loop (in-memory queue double)", () => {
  it("always-failing channel → dead after exactly maxAttempts (5), one dead letter; the other channel is sent", async () => {
    const queue = new InMemoryDeliveryQueue();
    const email = createMockEmailChannel("always");
    const push = createMockPushChannel();
    const emailId = queue.add("r1", "mock-email");
    const pushId = queue.add("r1", "mock-push");
    const worker = new DeliveryWorker({ queue, adapters: [push, email], maxAttempts: 5 });
    await drain(worker);
    expect(queue.rows.get(emailId)).toMatchObject({ status: "dead", attempts: 5 });
    expect(queue.deadLetters).toEqual([emailId]);
    expect(email.calls).toHaveLength(5);
    expect(queue.rows.get(pushId)).toMatchObject({ status: "sent", attempts: 1 });
  });

  it("fails twice then succeeds → sent with attempts 3 and the same idempotency key on all 3 calls", async () => {
    const queue = new InMemoryDeliveryQueue();
    const push = createMockPushChannel({ failFirst: 2 });
    const id = queue.add("r2", "mock-push");
    const worker = new DeliveryWorker({ queue, adapters: [push] });
    await drain(worker);
    expect(queue.rows.get(id)).toMatchObject({ status: "sent", attempts: 3 });
    expect(push.calls.map((c) => c.outcome)).toEqual(["failed", "failed", "accepted"]);
    expect(new Set(push.calls.map((c) => c.idempotencyKey))).toEqual(new Set(["r2:mock-push"]));
  });

  it("a lease that expires at the attempt budget is dead-lettered, never sent again (adapter called maxAttempts times)", async () => {
    const queue = new InMemoryDeliveryQueue();
    const id = queue.add("r4", "mock-push");
    // Two attempts whose leases expire without a settled outcome (a hung send / a crashed worker).
    expect(await queue.claim({ channels: ["mock-push"], maxAttempts: 2 })).toHaveLength(1);
    queue.expireLease(id);
    expect(await queue.claim({ channels: ["mock-push"], maxAttempts: 2 })).toHaveLength(1);
    queue.expireLease(id);
    expect(await queue.claim({ channels: ["mock-push"], maxAttempts: 2 })).toEqual([]);

    const push = createMockPushChannel();
    const worker = new DeliveryWorker({ queue, adapters: [push], maxAttempts: 2 });
    expect(await worker.runOnce()).toEqual({ claimed: 0, sent: 0, retried: 0, dead: 1, leaseLost: 0 });
    expect(push.calls).toHaveLength(0);
    expect(queue.rows.get(id)).toMatchObject({ status: "dead", attempts: 2 });
    expect(queue.deadLetters).toEqual([id]);
    expect(await worker.runOnce()).toEqual({ claimed: 0, sent: 0, retried: 0, dead: 0, leaseLost: 0 });
  });

  it("claims only the channels it has adapters for", async () => {
    const queue = new InMemoryDeliveryQueue();
    const emailId = queue.add("r3", "mock-email");
    const worker = new DeliveryWorker({ queue, adapters: [createMockPushChannel()] });
    expect((await worker.runOnce()).claimed).toBe(0);
    expect(queue.rows.get(emailId)).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("rejects duplicate or missing adapters", () => {
    const queue = new InMemoryDeliveryQueue();
    expect(() => new DeliveryWorker({ queue, adapters: [] })).toThrow(/at least one/);
    expect(() => new DeliveryWorker({ queue, adapters: [createMockPushChannel(), createMockPushChannel()] })).toThrow(
      /two adapters/
    );
  });
});

describe("W11-N copied §M9.4 bounded policy", () => {
  it("capped exponential backoff, deterministic and finite", () => {
    expect(computeRetryDelayMs(1)).toBe(DEFAULT_RETRY_POLICY.baseMs);
    expect(computeRetryDelayMs(2)).toBe(2_000);
    expect(computeRetryDelayMs(4)).toBe(8_000);
    expect(computeRetryDelayMs(50)).toBe(DEFAULT_RETRY_POLICY.maxMs);
    expect(computeRetryDelayMs(Number.NaN)).toBe(DEFAULT_RETRY_POLICY.baseMs);
    expect(computeRetryDelayMs(3, { baseMs: Number.POSITIVE_INFINITY, factor: -1 })).toBe(DEFAULT_RETRY_POLICY.baseMs);
  });

  it("the attempt budget is finite and clamped (default 5)", () => {
    expect(clampMaxAttempts(undefined)).toBe(5);
    expect(clampMaxAttempts(Number.POSITIVE_INFINITY)).toBe(5);
    expect(clampMaxAttempts(0)).toBe(1);
    expect(clampMaxAttempts(10_000)).toBe(100);
  });

  it("error text is bounded and secret-safe", () => {
    const text = sanitizeDeliveryError(new Error("boom postgres://u:p@host/db Bearer abc.def password=hunter2\n\nx"));
    expect(text).not.toMatch(/hunter2|u:p@host|abc\.def/);
    expect(sanitizeDeliveryError("y".repeat(5_000)).length).toBe(1_000);
    expect(sanitizeDeliveryError("   \n ")).toBe("unknown error");
  });
});

describe("W11-N mock channels", () => {
  it("record every call, never open a socket, and dedupe accepted messages by idempotency key", async () => {
    const email = createMockEmailChannel();
    const message = {
      recordId: "r",
      deliveryId: "d",
      channel: "mock-email" as const,
      recipientUserId: "00000000-0000-4000-8000-000000000001",
      kind: "social.like" as const,
      sourceContext: "social" as const,
      sourceKey: "social.like:k",
      params: {},
      attempt: 1,
    };
    await email.send("r:mock-email", message);
    await email.send("r:mock-email", { ...message, attempt: 2 });
    expect(email.calls).toHaveLength(2);
    expect(email.deliveredKeys()).toEqual(["r:mock-email"]);
    email.setFailureMode("always");
    await expect(email.send("r2:mock-email", message)).rejects.toThrow(/mock failure/);
  });
});
