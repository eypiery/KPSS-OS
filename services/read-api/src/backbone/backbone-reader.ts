/**
 * @fileoverview Minimal consumer-side adapter over the accepted Node event-backbone
 * TRANSPORT tables (W4-B). It reads `event_backbone.messages` and acknowledges through
 * `event_backbone.consumer_receipts` — transport consumption, NOT foreign-domain DB
 * access; it imports no `progress-api` code.
 *
 * WHAT THIS IS AND IS NOT
 *  - It is bounded retrieval with an EXPLICIT subscription filter (a reader refuses to
 *    consume "everything").
 *  - The retrieval order (`published_at`, `event_id`) is a bounded SCAN ORDER ONLY. It
 *    is NOT a domain ordering signal and there is NO cursor: `published_at` is the
 *    publish transaction's start time, not commit order, so a cursor on it could skip a
 *    late-committing row. Correctness comes entirely from the producer sequence the
 *    apply engine uses; "what is left to deliver" is simply "not yet receipted by this
 *    consumer".
 *  - A receipt is a TRANSPORT ACK only ("this consumer no longer needs normal delivery of
 *    that event"). It is NEVER projection authority — that lives in L4. A caller must ack
 *    ONLY after its L4 transaction committed.
 *  - There is NO claim / lease: two instances may fetch the same message; correctness is
 *    preserved by the L4 checkpoint lock + sequence idempotency, and a duplicate ack is
 *    harmless.
 *  - NO retention / pruning: the backbone is not a permanent archive; recovery is
 *    source snapshot + tail, never permanent transport retention.
 */

import postgres from "postgres";
import { InvalidProjectionInputError, NoSubscriptionError } from "../projection/errors.js";
import { isUuid } from "../projection/model.js";
import type { EventSubscription } from "../projection/ordered-source.js";

const CONSUMER_NAME_RE = /^[a-z][a-z0-9_.-]{0,63}$/;
const MAX_BATCH = 500;

export interface BackboneMessage {
  readonly eventId: string;
  readonly eventType: string;
  readonly contractVersion: string;
  /** The stored envelope — parsed when the transport stored it as a JSON string. */
  readonly envelope: unknown;
  readonly publishedAt: string;
}

function parseEnvelope(raw: unknown): unknown {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

/** De-duplicated subscription filter rows for the SQL join. */
function filterRows(subscriptions: readonly EventSubscription[]): Array<{ eventType: string; versionPrefix: string }> {
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) throw new NoSubscriptionError();
  const seen = new Set<string>();
  const rows: Array<{ eventType: string; versionPrefix: string }> = [];
  for (const s of subscriptions) {
    if (typeof s?.eventType !== "string" || s.eventType.length === 0 || !Number.isSafeInteger(s.contractMajor) || s.contractMajor < 0) {
      throw new InvalidProjectionInputError("every subscription needs an explicit event type and contract major");
    }
    const key = `${s.eventType}@${s.contractMajor}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ eventType: s.eventType, versionPrefix: `${s.contractMajor}.` });
  }
  return rows;
}

export class BackboneReader {
  constructor(
    private readonly backboneSql: postgres.Sql,
    readonly consumerName: string,
  ) {
    if (typeof consumerName !== "string" || !CONSUMER_NAME_RE.test(consumerName)) {
      throw new InvalidProjectionInputError("consumer name must match ^[a-z][a-z0-9_.-]{0,63}$");
    }
  }

  /**
   * Up to `limit` messages this consumer has NOT yet receipted that match an explicit
   * subscription. Retrieval order is a bounded scan order only.
   */
  async fetchBatch(subscriptions: readonly EventSubscription[], limit: number): Promise<BackboneMessage[]> {
    const rows = filterRows(subscriptions);
    const bounded = Math.max(1, Math.min(Math.trunc(limit) || 1, MAX_BATCH));
    const fetched = await this.backboneSql`
      SELECT m.event_id, m.event_type, m.contract_version, m.envelope, m.published_at
      FROM event_backbone.messages m
      JOIN (
        SELECT s->>'eventType' AS event_type, s->>'versionPrefix' AS version_prefix
        FROM jsonb_array_elements(${this.backboneSql.json(rows as never)}::jsonb) s
      ) f ON m.event_type = f.event_type AND starts_with(m.contract_version, f.version_prefix)
      LEFT JOIN event_backbone.consumer_receipts r
        ON r.consumer_name = ${this.consumerName} AND r.event_id = m.event_id
      WHERE r.event_id IS NULL
      ORDER BY m.published_at, m.event_id
      LIMIT ${bounded}
    `;
    return fetched.map((r) => ({
      eventId: String(r.event_id),
      eventType: String(r.event_type),
      contractVersion: String(r.contract_version),
      envelope: parseEnvelope(r.envelope),
      publishedAt: r.published_at instanceof Date ? r.published_at.toISOString() : new Date(String(r.published_at)).toISOString(),
    }));
  }

  /**
   * Transport ACK. Call ONLY after the L4 transaction for this event COMMITTED. Idempotent:
   * acknowledging twice is harmless. Never an authority for projection state.
   */
  async ack(eventId: string): Promise<void> {
    if (!isUuid(eventId)) throw new InvalidProjectionInputError("event id must be a UUID");
    await this.backboneSql`
      INSERT INTO event_backbone.consumer_receipts (consumer_name, event_id)
      VALUES (${this.consumerName}, ${eventId}::uuid)
      ON CONFLICT (consumer_name, event_id) DO NOTHING
    `;
  }

  /** Transport-side CONSUMER backlog for these subscriptions: unreceipted count + oldest age (no ids). */
  async backlog(subscriptions: readonly EventSubscription[]): Promise<{ pendingCount: number; oldestPendingAgeSeconds: number | null }> {
    const rows = filterRows(subscriptions);
    const [row] = await this.backboneSql`
      SELECT count(*)::text AS pending,
             EXTRACT(EPOCH FROM (now() - min(m.published_at)))::bigint::text AS oldest_age
      FROM event_backbone.messages m
      JOIN (
        SELECT s->>'eventType' AS event_type, s->>'versionPrefix' AS version_prefix
        FROM jsonb_array_elements(${this.backboneSql.json(rows as never)}::jsonb) s
      ) f ON m.event_type = f.event_type AND starts_with(m.contract_version, f.version_prefix)
      LEFT JOIN event_backbone.consumer_receipts r
        ON r.consumer_name = ${this.consumerName} AND r.event_id = m.event_id
      WHERE r.event_id IS NULL
    `;
    const pending = Number(row?.pending ?? 0);
    return {
      pendingCount: pending,
      oldestPendingAgeSeconds: pending > 0 && row?.oldest_age != null ? Number(row.oldest_age) : null,
    };
  }
}
