/**
 * @fileoverview W11-R — the Notifications consume-side read of the platform event backbone (WAVE11_EXECUTION_BRIEF §4
 * W11-R, D-W11-2, D-W11-10). Copied (not extracted) from W6-M's
 * `services/content-api/src/materializer/platform-backbone-reader.ts`, the TypeScript port of the Spring
 * `KeBackboneReader`:
 *
 *   - rows of `platform_event_backbone` are ordered and paged by the ROW pair `(append_xid, event_id)` within ONE event
 *     type (`(event_type, append_xid, event_id)` keyset, served by `idx_platform_event_backbone_type_append_xid_event_id`);
 *   - only rows whose `append_xid` is strictly below `pg_snapshot_xmin(pg_current_snapshot())` are returned, so a
 *     still-running earlier backbone transaction can never be overtaken (a late-committing lower xid is never skipped);
 *   - a page never splits one backbone transaction (same-xid continuation by `event_id`), staying ≤
 *     {@link BACKBONE_MAX_BATCH}; a single transaction larger than the bound fails closed
 *     ({@link BackboneTransactionTooLargeError});
 *   - EXACT subscription: `notification.created` (the event type a bound parameter). Envelope validation is the
 *     consumer's job (an invalid envelope becomes a durable incident there, never a silent skip).
 *
 * The exported API takes an injected `postgres` `Sql` (or a {@link BackboneQueryPort}); this module never reads
 * configuration (only `consumer-index.ts` wires `consumer-config.ts` → connection → reader). SELECT only.
 */

import postgres, { type Sql } from "postgres";
import { NOTIFICATION_CREATED_EVENT_TYPE } from "@kpss/contracts";

/** The one subscribed event type. */
export const NOTIFICATIONS_SUBSCRIBED_EVENT_TYPE = NOTIFICATION_CREATED_EVENT_TYPE;

/** Upper bound of one poll (rows), as `KeBackboneReader.MAX_BATCH`. */
export const BACKBONE_MAX_BATCH = 500;

/** The `application_name` of a connection this module opens. */
export const BACKBONE_READER_APPLICATION_NAME = "kpss-notifications-consumer";

/** One keyset position `(append_xid, event_id)`; `appendXid` is a DECIMAL string (xid8 exceeds 2^53). */
export interface BackboneCursor {
  readonly appendXid: string;
  readonly eventId: string;
}

/** The position before every row. */
export const BACKBONE_START_CURSOR: BackboneCursor = Object.freeze({
  appendXid: "0",
  eventId: "00000000-0000-0000-0000-000000000000",
});

/** One raw backbone row (the wire `envelope` column as text). */
export interface BackboneRow {
  readonly eventId: string;
  readonly eventType: string;
  readonly appendXid: string;
  readonly envelopeJson: string;
}

/** The SQL the reader needs, as a port (the postgres adapter below; unit tests may use a fake). */
export interface BackboneQueryPort {
  /** Settled rows (below the visibility horizon) of `eventType` strictly after `cursor`, ascending, at most `limit`. */
  selectSettledAfter(eventType: string, cursor: BackboneCursor, limit: number): Promise<BackboneRow[]>;
  /** Rows of `eventType` in transaction `appendXid` with `event_id > afterEventId`, ascending by event id, at most `limit`. */
  selectSameXidAfter(eventType: string, appendXid: string, afterEventId: string, limit: number): Promise<BackboneRow[]>;
}

export class BackboneTransactionTooLargeError extends Error {
  constructor(
    readonly eventType: string,
    readonly appendXid: string,
  ) {
    super(`backbone transaction ${appendXid} holds more than ${BACKBONE_MAX_BATCH} ${eventType} rows after the cursor`);
    this.name = "BackboneTransactionTooLargeError";
  }
}

const DECIMAL_XID = /^(0|[1-9][0-9]{0,19})$/;
const ANY_UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function assertBackboneCursor(cursor: BackboneCursor): void {
  if (!DECIMAL_XID.test(cursor.appendXid) || !ANY_UUID.test(cursor.eventId)) {
    throw new RangeError("backbone cursor must be {appendXid: decimal string, eventId: uuid}");
  }
}

interface RawRow {
  event_id: string;
  event_type: string;
  envelope_json: string;
  append_xid: string;
}

const toRow = (r: RawRow): BackboneRow => ({
  eventId: r.event_id,
  eventType: r.event_type,
  appendXid: r.append_xid,
  envelopeJson: r.envelope_json,
});

/** The {@link BackboneQueryPort} over a `postgres` connection (SELECT only, every value a bound parameter). */
export function postgresBackboneQueryPort(sql: Sql): BackboneQueryPort {
  return Object.freeze({
    async selectSettledAfter(eventType: string, cursor: BackboneCursor, limit: number): Promise<BackboneRow[]> {
      const rows = await sql<RawRow[]>`
        SELECT event_id::text AS event_id, event_type, envelope::text AS envelope_json, append_xid::text AS append_xid
        FROM platform_event_backbone
        WHERE event_type = ${eventType}
          AND (append_xid, event_id) > (${cursor.appendXid}::xid8, ${cursor.eventId}::uuid)
          AND append_xid < pg_snapshot_xmin(pg_current_snapshot())
        ORDER BY append_xid, event_id
        LIMIT ${limit}`;
      return rows.map(toRow);
    },
    async selectSameXidAfter(eventType: string, appendXid: string, afterEventId: string, limit: number): Promise<BackboneRow[]> {
      const rows = await sql<RawRow[]>`
        SELECT event_id::text AS event_id, event_type, envelope::text AS envelope_json, append_xid::text AS append_xid
        FROM platform_event_backbone
        WHERE event_type = ${eventType} AND append_xid = ${appendXid}::xid8 AND event_id > ${afterEventId}::uuid
        ORDER BY event_id
        LIMIT ${limit}`;
      return rows.map(toRow);
    },
  });
}

/**
 * Opens a dedicated READ-ONLY connection to the backbone (`default_transaction_read_only = on`, one connection,
 * `application_name` = {@link BACKBONE_READER_APPLICATION_NAME}). The caller ends it.
 */
export function openBackboneReadConnection(url: string): Sql {
  return postgres(url, {
    max: 1,
    prepare: false,
    connect_timeout: 10,
    idle_timeout: 5,
    onnotice: () => undefined,
    connection: { application_name: BACKBONE_READER_APPLICATION_NAME, default_transaction_read_only: true },
  });
}

/**
 * The next bounded batch of SETTLED rows of `eventType` strictly after `cursor`: whole backbone transactions only, at
 * most {@link BACKBONE_MAX_BATCH} rows in total (at most `limit` unless the last transaction needs completing).
 */
export async function pollBackbone(
  port: BackboneQueryPort,
  eventType: string,
  cursor: BackboneCursor,
  limit = BACKBONE_MAX_BATCH,
): Promise<BackboneRow[]> {
  assertBackboneCursor(cursor);
  const bounded = Math.min(Math.max(1, Math.trunc(limit)), BACKBONE_MAX_BATCH);
  const page = await port.selectSettledAfter(eventType, cursor, bounded);
  if (page.length < bounded) return page; // everything settled after the cursor fits: every transaction is whole
  const last = page[page.length - 1]!;
  // one row more than the budget allows: seeing it proves the completion does not fit
  const budget = BACKBONE_MAX_BATCH - page.length + 1;
  const rest = await port.selectSameXidAfter(eventType, last.appendXid, last.eventId, budget);
  if (page.length + rest.length <= BACKBONE_MAX_BATCH) return [...page, ...rest];
  let firstOfLast = page.length - 1;
  while (firstOfLast > 0 && page[firstOfLast - 1]!.appendXid === last.appendXid) firstOfLast--;
  if (firstOfLast > 0) return page.slice(0, firstOfLast); // leave the last transaction whole for the next poll
  throw new BackboneTransactionTooLargeError(eventType, last.appendXid);
}
