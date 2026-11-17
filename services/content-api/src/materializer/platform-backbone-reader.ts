/**
 * W6-M — the content-delivery consume-side read of the platform event backbone (WAVE6_EXECUTION_BRIEF §2 T4, T5; §4 W6-M;
 * §1 C19, C25; §7 R1-6(b)). A TypeScript port of the Spring `KeBackboneReader`
 * (platform-knowledge-engine `shadow/KeBackboneReader.java`):
 *
 *   - rows of `platform_event_backbone` are ordered and paged by the ROW pair `(append_xid, event_id)` — never by
 *     `published_at`;
 *   - only rows whose `append_xid` is strictly below `pg_snapshot_xmin(pg_current_snapshot())` are returned, so a
 *     still-running earlier backbone transaction can never be overtaken (a late-committing lower xid is never skipped);
 *   - a page never splits one backbone transaction: a page that ends inside a transaction is completed (same-xid
 *     continuation by `event_id`), the total staying ≤ {@link BACKBONE_MAX_BATCH}; a transaction that does not fit is
 *     left whole for the next poll, and a single transaction larger than the bound fails closed
 *     ({@link BackboneTransactionTooLargeError});
 *   - EXACT subscription (C19): `knowledge_engine.content_version.published` v1 and
 *     `question_bank.question_version.published` v1, the event type a bound parameter;
 *   - the WIRE form is read: the `envelope` column (R1-6(b) — `canonical_envelope` carries explicit JSON nulls for unset
 *     optionals and is the identity form only); every envelope is validated with
 *     `validateKeContentVersionPublishedEvent` / `validateQuestionBankQuestionVersionPublishedEvent`; an invalid one throws
 *     {@link BackboneEnvelopeInvalidError} (an incident for the materializer — never a silent skip);
 *   - consumers dedupe by VERSION id, never by event id (C25): a redelivery of the same version with identical identity is
 *     dropped, the same version id with a different identity throws {@link BackboneVersionConflictError}.
 *
 * Connection: the exported API takes an INJECTED `postgres` `Sql` (or a URL it opens itself, read-only). This module never
 * imports `materializer/config.ts` (only `materializer-index.ts` wires config → connection → reader), so W6-P's
 * `published-set-reader.ts` and the live-PG test pass their own connection. SELECT only.
 */

import postgres, { type Sql } from "postgres";
import {
  KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE,
  QUESTION_BANK_QUESTION_VERSION_PUBLISHED_EVENT_TYPE,
  validateKeContentVersionPublishedEvent,
  validateQuestionBankQuestionVersionPublishedEvent,
  type KeContentVersionPublishedEvent,
  type QuestionBankQuestionVersionPublishedEvent,
} from "@kpss/contracts";

/** The two subscribed event types, in the fixed order the materializer reads them (C19). */
export const BACKBONE_SUBSCRIBED_EVENT_TYPES = [
  KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE,
  QUESTION_BANK_QUESTION_VERSION_PUBLISHED_EVENT_TYPE,
] as const;
export type BackboneSubscribedEventType = (typeof BACKBONE_SUBSCRIBED_EVENT_TYPES)[number];

/** Upper bound of one poll (rows), as `KeBackboneReader.MAX_BATCH`. */
export const BACKBONE_MAX_BATCH = 500;

/** The `application_name` of a connection this module opens itself. */
export const BACKBONE_READER_APPLICATION_NAME = "kpss-content-materializer";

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

/** event type → last consumed position (a type not consumed yet is absent). */
export type BackboneCursors = Partial<Record<BackboneSubscribedEventType, BackboneCursor>>;

/** One raw backbone row (the wire `envelope` column as text). */
export interface BackboneRow {
  readonly eventId: string;
  readonly eventType: string;
  readonly appendXid: string;
  readonly envelopeJson: string;
}

/** The SQL the reader needs, as a port (the postgres adapter below; unit tests use an in-memory fake). */
export interface BackboneQueryPort {
  /** Settled rows (below the visibility horizon) of `eventType` strictly after `cursor`, ascending, at most `limit`. */
  selectSettledAfter(eventType: string, cursor: BackboneCursor, limit: number): Promise<BackboneRow[]>;
  /** Rows of `eventType` in transaction `appendXid` with `event_id > afterEventId`, ascending by event id, at most `limit`. */
  selectSameXidAfter(eventType: string, appendXid: string, afterEventId: string, limit: number): Promise<BackboneRow[]>;
  /** Every visible row of `eventType` strictly after `cursor` — NO horizon filter. */
  countAfter(eventType: string, cursor: BackboneCursor): Promise<number>;
}

interface PublishedEventBase {
  readonly eventId: string;
  readonly appendXid: string;
  /** KE ContentVersion id / QB QuestionVersion id (lowercase) — the dedupe key (C25). */
  readonly versionId: string;
  /** KE artifact id / QB question id — the per-artifact publish-sequence key. */
  readonly artifactId: string;
  readonly publishSequence: number;
  readonly contentHash: string;
}

export interface PublishedKeContentVersion extends PublishedEventBase {
  readonly eventType: typeof KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE;
  readonly envelope: KeContentVersionPublishedEvent;
}

export interface PublishedQuestionVersion extends PublishedEventBase {
  readonly eventType: typeof QUESTION_BANK_QUESTION_VERSION_PUBLISHED_EVENT_TYPE;
  readonly envelope: QuestionBankQuestionVersionPublishedEvent;
}

export type PublishedVersionEvent = PublishedKeContentVersion | PublishedQuestionVersion;

export interface BackboneReadResult {
  /** Validated, version-deduplicated events, per type in backbone order (KE first, then QB). */
  readonly events: readonly PublishedVersionEvent[];
  /** The cursors after this read (advanced over every row read, duplicates included). */
  readonly cursors: BackboneCursors;
  /** Raw rows read (duplicates included). */
  readonly rowsRead: number;
  /** Rows dropped as same-identity redeliveries of a version already read in this pass (C25). */
  readonly duplicatesDropped: number;
}

export class BackboneEnvelopeInvalidError extends Error {
  constructor(
    readonly eventType: string,
    readonly eventId: string,
    readonly appendXid: string,
    readonly reason: string,
  ) {
    super(`backbone row ${eventId} (${eventType}, xid ${appendXid}) is not a valid v1 envelope: ${reason}`);
    this.name = "BackboneEnvelopeInvalidError";
  }
}

export class BackboneVersionConflictError extends Error {
  constructor(
    readonly eventType: string,
    readonly versionId: string,
    readonly eventId: string,
  ) {
    super(`version ${versionId} (${eventType}) was published twice with a different identity (event ${eventId})`);
    this.name = "BackboneVersionConflictError";
  }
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

function assertCursor(cursor: BackboneCursor): void {
  if (!DECIMAL_XID.test(cursor.appendXid) || !ANY_UUID.test(cursor.eventId)) {
    throw new RangeError("backbone cursor must be {appendXid: decimal string, eventId: uuid}");
  }
}

function assertSubscribed(eventType: string): asserts eventType is BackboneSubscribedEventType {
  if (!(BACKBONE_SUBSCRIBED_EVENT_TYPES as readonly string[]).includes(eventType)) {
    throw new RangeError(`not a subscribed event type: ${eventType}`);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The postgres adapter
// ---------------------------------------------------------------------------------------------------------------------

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
    async countAfter(eventType: string, cursor: BackboneCursor): Promise<number> {
      const [row] = await sql<{ n: string }[]>`
        SELECT count(*)::text AS n FROM platform_event_backbone
        WHERE event_type = ${eventType} AND (append_xid, event_id) > (${cursor.appendXid}::xid8, ${cursor.eventId}::uuid)`;
      return Number(row?.n ?? "0");
    },
  });
}

/**
 * Opens a dedicated READ-ONLY connection to the backbone (`default_transaction_read_only = on`, one connection,
 * `application_name` = {@link BACKBONE_READER_APPLICATION_NAME}). The caller ends it.
 */
export function openBackboneConnection(url: string): Sql {
  return postgres(url, {
    max: 1,
    prepare: false,
    connect_timeout: 10,
    idle_timeout: 5,
    onnotice: () => undefined,
    connection: { application_name: BACKBONE_READER_APPLICATION_NAME, default_transaction_read_only: true },
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Polling (the KeBackboneReader algorithm) and validated reads
// ---------------------------------------------------------------------------------------------------------------------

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
  assertCursor(cursor);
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

function parseEnvelope(row: BackboneRow): PublishedVersionEvent {
  const invalid = (reason: string): never => {
    throw new BackboneEnvelopeInvalidError(row.eventType, row.eventId, row.appendXid, reason);
  };
  let envelope: unknown;
  try {
    envelope = JSON.parse(row.envelopeJson) as unknown;
  } catch {
    return invalid("envelope is not JSON");
  }
  const id = (envelope as { eventId?: unknown } | null)?.eventId;
  if (typeof id !== "string" || id.toLowerCase() !== row.eventId.toLowerCase()) invalid("envelope eventId differs from the row event_id");
  if (row.eventType === KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE) {
    if (!validateKeContentVersionPublishedEvent(envelope)) return invalid("not a valid knowledge_engine.content_version.published v1 envelope");
    const p = envelope.payload;
    return {
      eventType: KE_CONTENT_VERSION_PUBLISHED_EVENT_TYPE,
      eventId: row.eventId,
      appendXid: row.appendXid,
      versionId: p.contentVersionId,
      artifactId: p.artifactId,
      publishSequence: p.publishSequence,
      contentHash: p.contentHash,
      envelope,
    };
  }
  if (row.eventType === QUESTION_BANK_QUESTION_VERSION_PUBLISHED_EVENT_TYPE) {
    if (!validateQuestionBankQuestionVersionPublishedEvent(envelope)) return invalid("not a valid question_bank.question_version.published v1 envelope");
    const p = envelope.payload;
    return {
      eventType: QUESTION_BANK_QUESTION_VERSION_PUBLISHED_EVENT_TYPE,
      eventId: row.eventId,
      appendXid: row.appendXid,
      versionId: p.questionVersionId,
      artifactId: p.questionId,
      publishSequence: p.publishSequence,
      contentHash: p.contentHash,
      envelope,
    };
  }
  return invalid("unsubscribed event type");
}

function sameIdentity(a: PublishedVersionEvent, b: PublishedVersionEvent): boolean {
  return a.artifactId === b.artifactId && a.publishSequence === b.publishSequence && a.contentHash === b.contentHash;
}

export interface PlatformBackboneReader {
  /** One bounded poll of raw rows (see {@link pollBackbone}). */
  poll(eventType: BackboneSubscribedEventType, cursor: BackboneCursor | null, limit?: number): Promise<BackboneRow[]>;
  /** Visible rows of `eventType` after `cursor`, settled or not. */
  backlog(eventType: BackboneSubscribedEventType, cursor: BackboneCursor | null): Promise<number>;
  /**
   * Drains every SETTLED row of both subscribed types after `cursors`, validating each envelope and deduplicating by
   * version id. Throws {@link BackboneEnvelopeInvalidError} / {@link BackboneVersionConflictError} /
   * {@link BackboneTransactionTooLargeError} (nothing is returned then: the caller must not advance).
   */
  readSince(cursors: BackboneCursors | null): Promise<BackboneReadResult>;
  /** Ends the connection iff this reader opened it from a URL (an injected `Sql` stays the caller's). */
  close(): Promise<void>;
}

/** A reader over a {@link BackboneQueryPort}. */
export function createBackboneReaderOverPort(port: BackboneQueryPort, onClose: () => Promise<void> = async () => undefined): PlatformBackboneReader {
  return Object.freeze({
    poll(eventType: BackboneSubscribedEventType, cursor: BackboneCursor | null, limit?: number) {
      assertSubscribed(eventType);
      return pollBackbone(port, eventType, cursor ?? BACKBONE_START_CURSOR, limit);
    },
    async backlog(eventType: BackboneSubscribedEventType, cursor: BackboneCursor | null) {
      assertSubscribed(eventType);
      const at = cursor ?? BACKBONE_START_CURSOR;
      assertCursor(at);
      return port.countAfter(eventType, at);
    },
    async readSince(cursors: BackboneCursors | null): Promise<BackboneReadResult> {
      const next: Record<string, BackboneCursor> = {};
      for (const [type, cursor] of Object.entries(cursors ?? {})) {
        assertSubscribed(type);
        if (cursor) {
          assertCursor(cursor);
          next[type] = { appendXid: cursor.appendXid, eventId: cursor.eventId };
        }
      }
      const events: PublishedVersionEvent[] = [];
      const byVersion = new Map<string, PublishedVersionEvent>();
      let rowsRead = 0;
      let duplicatesDropped = 0;
      for (const eventType of BACKBONE_SUBSCRIBED_EVENT_TYPES) {
        let cursor = next[eventType] ?? BACKBONE_START_CURSOR;
        for (;;) {
          const page = await pollBackbone(port, eventType, cursor);
          if (page.length === 0) break;
          for (const row of page) {
            if (row.eventType !== eventType) {
              throw new BackboneEnvelopeInvalidError(row.eventType, row.eventId, row.appendXid, `row type differs from the polled type ${eventType}`);
            }
            const event = parseEnvelope(row);
            const key = `${eventType}\u0000${event.versionId}`;
            const prior = byVersion.get(key);
            if (prior) {
              if (!sameIdentity(prior, event)) throw new BackboneVersionConflictError(eventType, event.versionId, event.eventId);
              duplicatesDropped++;
            } else {
              byVersion.set(key, event);
              events.push(event);
            }
          }
          rowsRead += page.length;
          const last = page[page.length - 1]!;
          cursor = { appendXid: last.appendXid, eventId: last.eventId };
          next[eventType] = cursor;
        }
      }
      return { events, cursors: next as BackboneCursors, rowsRead, duplicatesDropped };
    },
    close: onClose,
  });
}

/**
 * The backbone reader over an injected `postgres` connection (caller-owned) or a URL (opened read-only here and ended
 * by {@link PlatformBackboneReader.close}).
 */
export function createPlatformBackboneReader(connection: Sql | string): PlatformBackboneReader {
  if (typeof connection === "string") {
    const sql = openBackboneConnection(connection);
    return createBackboneReaderOverPort(postgresBackboneQueryPort(sql), () => sql.end({ timeout: 2 }));
  }
  return createBackboneReaderOverPort(postgresBackboneQueryPort(connection));
}
