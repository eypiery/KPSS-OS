/**
 * @fileoverview W11-N — the per-channel delivery worker (§J18; D-W11-10 copy of the §M9.4 `work-runner.ts` loop).
 *
 * One pass (`runOnce`): first dead-letter any due delivery that has already used its attempt budget (its last lease
 * expired without a settled outcome), then claim due deliveries for the channels this worker has adapters for (short
 * claim transaction; never one at or above the budget),
 * then for each claim call `ChannelAdapter.send(idempotencyKey, message)` OUTSIDE any transaction, then settle it
 * (sent / failed with backoff / dead + DLQ). The loop never holds a claim transaction during an adapter call.
 *
 * OFF BY DEFAULT: {@link startDeliveryWorker} does nothing, and touches no database, unless the configuration says
 * `deliveryWorkerEnabled` (`NOTIFICATIONS_DELIVERY_WORKER_ENABLED=1`). The HTTP app never starts it.
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import type { ChannelAdapter } from "../channels/channel-adapter.js";
import { clampMaxAttempts, type RetryPolicy } from "../domain/delivery-policy.js";
import { PostgresDeliveryQueue, type DeliveryQueue, type SettleOutcome } from "../domain/delivery-queue.js";
import type { NotificationChannel } from "../domain/types.js";
import type { NotificationsApiConfig } from "../app-config.js";

export interface DeliveryWorkerLogger {
  info(event: string, data?: Record<string, unknown>): void;
  warn(event: string, data?: Record<string, unknown>): void;
  error(event: string, data?: Record<string, unknown>): void;
}

const silentLogger: DeliveryWorkerLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };

export interface DeliveryWorkerOptions {
  queue: DeliveryQueue;
  adapters: readonly ChannelAdapter[];
  workerId?: string;
  batchSize?: number;
  leaseMs?: number;
  maxAttempts?: number;
  retryPolicy?: Partial<RetryPolicy>;
  logger?: DeliveryWorkerLogger;
}

export interface DeliveryPassResult {
  claimed: number;
  sent: number;
  retried: number;
  dead: number;
  leaseLost: number;
}

export class DeliveryWorker {
  readonly workerId: string;
  private readonly queue: DeliveryQueue;
  private readonly adapters: Map<NotificationChannel, ChannelAdapter>;
  private readonly batchSize?: number;
  private readonly leaseMs?: number;
  private readonly maxAttempts: number;
  private readonly retryPolicy?: Partial<RetryPolicy>;
  private readonly logger: DeliveryWorkerLogger;
  private loop: Promise<void> | null = null;
  private stopRequested = false;
  private wake: (() => void) | null = null;

  constructor(options: DeliveryWorkerOptions) {
    this.queue = options.queue;
    this.adapters = new Map();
    for (const adapter of options.adapters) {
      if (this.adapters.has(adapter.channel)) {
        throw new Error(`DeliveryWorker: two adapters registered for channel ${adapter.channel}`);
      }
      this.adapters.set(adapter.channel, adapter);
    }
    if (this.adapters.size === 0) throw new Error("DeliveryWorker: at least one channel adapter is required");
    this.workerId = options.workerId ?? `notifications-worker-${randomUUID()}`;
    this.batchSize = options.batchSize;
    this.leaseMs = options.leaseMs;
    this.maxAttempts = clampMaxAttempts(options.maxAttempts);
    this.retryPolicy = options.retryPolicy;
    this.logger = options.logger ?? silentLogger;
  }

  /** One claim → send → settle pass. Never throws for an adapter failure (it is a delivery outcome). */
  async runOnce(): Promise<DeliveryPassResult> {
    const result: DeliveryPassResult = { claimed: 0, sent: 0, retried: 0, dead: 0, leaseLost: 0 };
    const channels = [...this.adapters.keys()];
    const exhausted = await this.queue.deadLetterExhausted({
      channels,
      batchSize: this.batchSize,
      maxAttempts: this.maxAttempts,
    });
    if (exhausted > 0) {
      result.dead += exhausted;
      this.logger.warn("notification_delivery_dead_lettered_lease_expired", {
        workerId: this.workerId,
        count: exhausted,
        maxAttempts: this.maxAttempts,
      });
    }
    const claims = await this.queue.claim({
      channels,
      batchSize: this.batchSize,
      leaseMs: this.leaseMs,
      maxAttempts: this.maxAttempts,
    });
    result.claimed = claims.length;

    for (const claim of claims) {
      const adapter = this.adapters.get(claim.message.channel);
      let outcome: SettleOutcome;
      if (!adapter) {
        // Defensive: the claim filters by channel, so this cannot happen; fail the attempt rather than drop it.
        outcome = await this.queue.markFailed(claim, new Error(`no adapter for channel ${claim.message.channel}`), {
          maxAttempts: this.maxAttempts,
          retry: this.retryPolicy,
        });
      } else {
        let sendError: unknown = null;
        try {
          await adapter.send(claim.idempotencyKey, claim.message);
        } catch (err) {
          sendError = err ?? new Error("channel send failed");
        }
        outcome =
          sendError === null
            ? await this.queue.markSent(claim)
            : await this.queue.markFailed(claim, sendError, { maxAttempts: this.maxAttempts, retry: this.retryPolicy });
      }

      switch (outcome.status) {
        case "sent":
          result.sent += 1;
          break;
        case "failed":
          result.retried += 1;
          break;
        case "dead":
          result.dead += 1;
          this.logger.warn("notification_delivery_dead_lettered", {
            workerId: this.workerId,
            deliveryId: claim.deliveryId,
            channel: claim.message.channel,
            attempts: outcome.attempts,
          });
          break;
        case "lease_lost":
          result.leaseLost += 1;
          this.logger.warn("notification_delivery_lease_lost", { workerId: this.workerId, deliveryId: claim.deliveryId });
          break;
      }
    }
    return result;
  }

  /** Starts a polling loop: passes back-to-back while work is claimed, `pollIntervalMs` sleeps when idle. */
  start(pollIntervalMs = 1_000): void {
    if (this.loop) return;
    this.stopRequested = false;
    const interval = Number.isFinite(pollIntervalMs) && pollIntervalMs > 0 ? Math.trunc(pollIntervalMs) : 1_000;
    this.loop = (async () => {
      while (!this.stopRequested) {
        let claimed = 0;
        try {
          claimed = (await this.runOnce()).claimed;
        } catch (err) {
          this.logger.error("notification_delivery_pass_failed", {
            workerId: this.workerId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
        if (this.stopRequested) break;
        if (claimed === 0) {
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, interval);
            this.wake = () => {
              clearTimeout(t);
              resolve();
            };
          });
          this.wake = null;
        }
      }
    })();
  }

  /** Requests a stop and waits for the in-flight pass to finish. */
  async stop(): Promise<void> {
    this.stopRequested = true;
    this.wake?.();
    const loop = this.loop;
    this.loop = null;
    if (loop) await loop;
  }
}

export interface StartDeliveryWorkerDeps {
  /** Lazily supplies the Notifications DB client; NEVER called when the worker is disabled. */
  getSql: () => postgres.Sql;
  adapters: readonly ChannelAdapter[];
  retryPolicy?: Partial<RetryPolicy>;
  logger?: DeliveryWorkerLogger;
}

export type StartDeliveryWorkerResult =
  | { started: false; reason: "disabled" }
  | { started: true; worker: DeliveryWorker };

/**
 * The process-level gate. Disabled (the default) → returns `{ started: false }` without creating a client or running
 * any query. Enabled → requires a database URL (fail closed), builds the Postgres queue and starts the loop.
 */
export function startDeliveryWorker(config: NotificationsApiConfig, deps: StartDeliveryWorkerDeps): StartDeliveryWorkerResult {
  if (!config.deliveryWorkerEnabled) {
    deps.logger?.info("notification_delivery_worker_disabled", { flag: "NOTIFICATIONS_DELIVERY_WORKER_ENABLED" });
    return { started: false, reason: "disabled" };
  }
  if (!config.databaseUrl) {
    throw new Error("startDeliveryWorker: the delivery worker is enabled but the Notifications database URL is not set (fail closed).");
  }
  const enabled = new Set(config.enabledChannels);
  const adapters = deps.adapters.filter((a) => enabled.has(a.channel));
  const worker = new DeliveryWorker({
    queue: new PostgresDeliveryQueue(deps.getSql()),
    adapters,
    batchSize: config.worker.batchSize,
    leaseMs: config.worker.leaseMs,
    maxAttempts: config.worker.maxAttempts,
    retryPolicy: deps.retryPolicy,
    logger: deps.logger,
  });
  worker.start(config.worker.pollIntervalMs);
  return { started: true, worker };
}
