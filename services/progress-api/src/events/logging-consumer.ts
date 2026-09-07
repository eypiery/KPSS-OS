/**
 * @fileoverview Wave-1 logging / smoke consumer (MIGRATION_ROADMAP §M9.3 Phase
 * 27-29). It consumes from the LOCAL backbone, validates every envelope before
 * handling, logs a SAFE structured line, and records a transport-only receipt.
 *
 * NOT here: the Wave-4 operational-projection workers, any cross-domain listener,
 * any business projection state. At-least-once — a crash after the log but
 * before the receipt duplicates the log, never a business effect.
 */

import type postgres from "postgres";
import type { StructuredLogger } from "@kpss/service-core";
import {
  isEnrichedEventEnvelope,
  validateStudySessionCompletedV2Event,
  STUDY_SESSION_COMPLETED_EVENT_TYPE,
  type EnrichedEventEnvelope,
} from "@kpss/contracts";
import { abortableSleep } from "./relay-runner.js";

export const DEFAULT_SMOKE_CONSUMER_NAME = "wave1-logging-smoke" as const;

export interface ConsumeResult {
  handled: number;
  rejected: number;
  rejectedEventIds: string[];
}

export interface LoggingConsumerOptions {
  consumerName?: string;
  logger: Pick<StructuredLogger, "info" | "warn">;
  /** Test hook — the validated envelope, AFTER the safe log, BEFORE the receipt. */
  onHandled?: (event: EnrichedEventEnvelope<unknown>) => void;
}

function parse(raw: unknown): unknown {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

/** Only stable identifiers + small immutable facts — never the payload, never PII. */
function safeLogFields(e: Record<string, unknown>, publishedAt: string) {
  return {
    eventId: String(e.eventId ?? ""),
    type: String(e.type ?? ""),
    version: String(e.version ?? ""),
    producer: String(e.producer ?? ""),
    aggregateType: e.aggregateType != null ? String(e.aggregateType) : null,
    publishedAt,
  };
}

export class LoggingSmokeConsumer {
  private readonly consumerName: string;

  constructor(
    private readonly backboneSql: postgres.Sql,
    private readonly options: LoggingConsumerOptions,
  ) {
    this.consumerName = options.consumerName ?? DEFAULT_SMOKE_CONSUMER_NAME;
  }

  /**
   * Consume up to `limit` not-yet-receipted messages. A malformed / invalid
   * envelope is REJECTED (logged at warn, handler NOT invoked, no receipt) — it
   * never reaches the handler silently.
   */
  async consumeOnce(limit = 50): Promise<ConsumeResult> {
    const bounded = Math.max(1, Math.min(Math.trunc(limit) || 1, 500));
    const rows = await this.backboneSql<{ event_id: string; envelope: unknown; published_at: unknown }[]>`
      SELECT m.event_id, m.envelope, m.published_at
      FROM event_backbone.messages m
      LEFT JOIN event_backbone.consumer_receipts r
        ON r.consumer_name = ${this.consumerName} AND r.event_id = m.event_id
      WHERE r.event_id IS NULL
      ORDER BY m.published_at, m.event_id
      LIMIT ${bounded}
    `;

    const result: ConsumeResult = { handled: 0, rejected: 0, rejectedEventIds: [] };
    for (const row of rows) {
      const envelope = parse(row.envelope);
      const publishedAt =
        row.published_at instanceof Date ? row.published_at.toISOString() : new Date(String(row.published_at)).toISOString();

      if (!isEnrichedEventEnvelope(envelope)) {
        this.options.logger.warn("consumer_rejected_invalid_event", { eventId: String(row.event_id), consumer: this.consumerName });
        result.rejected += 1;
        result.rejectedEventIds.push(String(row.event_id));
        continue;
      }
      const e = envelope as unknown as Record<string, unknown>;
      if (e.type === STUDY_SESSION_COMPLETED_EVENT_TYPE && typeof e.version === "string" && e.version.startsWith("2.")) {
        if (!validateStudySessionCompletedV2Event(envelope)) {
          this.options.logger.warn("consumer_rejected_invalid_event", { eventId: String(row.event_id), consumer: this.consumerName });
          result.rejected += 1;
          result.rejectedEventIds.push(String(row.event_id));
          continue;
        }
      }

      this.options.logger.info("event_consumed", { consumer: this.consumerName, ...safeLogFields(e, publishedAt) });
      this.options.onHandled?.(envelope as EnrichedEventEnvelope<unknown>);

      // Transport-only receipt (at-least-once). A crash before this line
      // re-delivers the log on the next run — never a business effect.
      await this.backboneSql`
        INSERT INTO event_backbone.consumer_receipts (consumer_name, event_id)
        VALUES (${this.consumerName}, ${String(row.event_id)}::uuid)
        ON CONFLICT (consumer_name, event_id) DO NOTHING
      `;
      result.handled += 1;
    }
    return result;
  }
}

/** Minimal continuous loop for the smoke consumer, same shutdown discipline as the relay. */
export async function runConsumerLoop(
  consumer: LoggingSmokeConsumer,
  options: { signal: AbortSignal; idleSleepMs?: number; batchSize?: number },
): Promise<{ handled: number; rejected: number }> {
  const idle = options.idleSleepMs ?? 1000;
  const totals = { handled: 0, rejected: 0 };
  while (!options.signal.aborted) {
    const r = await consumer.consumeOnce(options.batchSize ?? 50);
    totals.handled += r.handled;
    totals.rejected += r.rejected;
    if (r.handled === 0) await abortableSleep(idle, options.signal);
  }
  return totals;
}
