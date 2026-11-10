/**
 * @fileoverview Consumer / projection-side operational state (W4-B) — a library, no
 * HTTP endpoint, no UI. LOW CARDINALITY ONLY: counts, one watermark gap and ages in
 * whole seconds. No user id, source stream, event id or any other business identifier
 * ever appears as a key or a value, and no numeric SLO / alert threshold is locked
 * (PLATFORM_ARCHITECTURE §R7: "bounded and observable — no numeric value locked").
 *
 * Three DIFFERENT lag concepts, kept apart on purpose:
 *   - RELAY lag        — the source outbox backlog (owned by the source's relay; NOT here);
 *   - CONSUMER lag     — backbone backlog + per-stream gaps/quarantine (THIS module, with
 *                        `BackboneReader.pendingCount` for the transport side);
 *   - PROJECTION freshness — `as_of` / `last_applied_at` / applied watermark of the L4 rows.
 *
 * `getStreamFreshness` is a KEYED read (a read model composes it into its freshness
 * metadata: applied watermark, highest seen, state, as_of); it is not a metric.
 */

import postgres from "postgres";
import { InvalidProjectionInputError } from "./errors.js";
import { assertProjectionIdentity, assertSourceName, assertSourceStream, type StreamAddress, type StreamState } from "./model.js";

export interface ProjectionStats {
  readonly streams: number;
  readonly byState: Readonly<Record<StreamState, number>>;
  /** Streams currently paused behind a gap. */
  readonly gapStreams: number;
  readonly bufferedEvents: number;
  readonly oldestBufferedAgeSeconds: number | null;
  /** Age of the oldest buffered event that belongs to a stream in GAP (when the gap opened, at the latest). */
  readonly oldestGapAgeSeconds: number | null;
  /** Active quarantine rows (routable + unroutable). */
  readonly quarantineActive: number;
  readonly unroutableQuarantineActive: number;
  readonly oldestQuarantineAgeSeconds: number | null;
  /** max(highest_seen_sequence - last_applied_sequence) across streams — the consumer-side sequence lag. */
  readonly maxSequenceLag: number;
  /** Aggregate watermarks (counts of source positions, not identifiers). */
  readonly maxAppliedSequence: number;
  readonly maxHighestSeenSequence: number;
  /** Freshness extremes (ISO) across streams that have applied something. */
  readonly newestLastAppliedAt: string | null;
  readonly oldestLastAppliedAt: string | null;
  readonly newestAsOf: string | null;
  readonly oldestAsOf: string | null;
}

export interface StatsFilter {
  readonly projectionName?: string;
  readonly projectionVersion?: number;
  /** W4-L: restrict to ONE source of the projection (a low-cardinality source name, never an identifier). */
  readonly sourceName?: string;
}

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}
function numOrNull(v: unknown): number | null {
  return v === null || v === undefined ? null : num(v);
}
function iso(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();
}

export async function getProjectionStats(sql: postgres.Sql, filter: StatsFilter = {}): Promise<ProjectionStats> {
  if (filter.projectionVersion !== undefined && filter.projectionName === undefined) {
    throw new InvalidProjectionInputError("a projection version filter requires a projection name");
  }
  if (filter.sourceName !== undefined) assertSourceName(filter.sourceName);
  const name = filter.projectionName ?? null;
  const version = filter.projectionVersion ?? null;
  const source = filter.sourceName ?? null;

  const [c] = await sql`
    SELECT
      count(*)::text AS streams,
      count(*) FILTER (WHERE stream_state = 'WARMING')::text AS warming,
      count(*) FILTER (WHERE stream_state = 'LIVE')::text AS live,
      count(*) FILTER (WHERE stream_state = 'GAP')::text AS gap,
      count(*) FILTER (WHERE stream_state = 'QUARANTINED')::text AS quarantined,
      coalesce(max(highest_seen_sequence - last_applied_sequence), 0)::text AS max_lag,
      coalesce(max(last_applied_sequence), 0)::text AS max_applied,
      coalesce(max(highest_seen_sequence), 0)::text AS max_seen,
      max(last_applied_at) AS newest_applied_at,
      min(last_applied_at) AS oldest_applied_at,
      max(as_of) AS newest_as_of,
      min(as_of) AS oldest_as_of
    FROM projection_checkpoints
    WHERE (${name}::text IS NULL OR projection_name = ${name})
      AND (${version}::int IS NULL OR projection_version = ${version})
      AND (${source}::text IS NULL OR source_name = ${source})
  `;
  const [b] = await sql`
    SELECT
      count(*)::text AS buffered,
      EXTRACT(EPOCH FROM (now() - min(b.buffered_at)))::bigint::text AS oldest_buffered_age,
      EXTRACT(EPOCH FROM (now() - min(b.buffered_at) FILTER (WHERE c.stream_state = 'GAP')))::bigint::text AS oldest_gap_age
    FROM projection_gap_buffer b
    JOIN projection_checkpoints c
      ON c.projection_name = b.projection_name AND c.projection_version = b.projection_version
     AND c.source_name = b.source_name AND c.source_stream = b.source_stream
    WHERE (${name}::text IS NULL OR b.projection_name = ${name})
      AND (${version}::int IS NULL OR b.projection_version = ${version})
      AND (${source}::text IS NULL OR b.source_name = ${source})
  `;
  const [q] = await sql`
    SELECT
      count(*)::text AS active,
      count(*) FILTER (WHERE source_stream IS NULL)::text AS unroutable,
      EXTRACT(EPOCH FROM (now() - min(first_seen_at)))::bigint::text AS oldest_age
    FROM projection_quarantine
    WHERE state = 'QUARANTINED'
      AND (${name}::text IS NULL OR projection_name = ${name})
      AND (${version}::int IS NULL OR projection_version = ${version})
      AND (${source}::text IS NULL OR source_name = ${source})
  `;

  const gap = num(c.gap);
  return {
    streams: num(c.streams),
    byState: { WARMING: num(c.warming), LIVE: num(c.live), GAP: gap, QUARANTINED: num(c.quarantined) },
    gapStreams: gap,
    bufferedEvents: num(b.buffered),
    oldestBufferedAgeSeconds: numOrNull(b.oldest_buffered_age),
    oldestGapAgeSeconds: numOrNull(b.oldest_gap_age),
    quarantineActive: num(q.active),
    unroutableQuarantineActive: num(q.unroutable),
    oldestQuarantineAgeSeconds: numOrNull(q.oldest_age),
    maxSequenceLag: num(c.max_lag),
    maxAppliedSequence: num(c.max_applied),
    maxHighestSeenSequence: num(c.max_seen),
    newestLastAppliedAt: iso(c.newest_applied_at),
    oldestLastAppliedAt: iso(c.oldest_applied_at),
    newestAsOf: iso(c.newest_as_of),
    oldestAsOf: iso(c.oldest_as_of),
  };
}

export interface StreamFreshness {
  readonly state: StreamState;
  readonly baselineAttached: boolean;
  /** The PROJECTION watermark: the last source position safely applied in this store. */
  readonly appliedWatermark: number;
  /** The highest SOURCE position observed (applied or buffered). */
  readonly highestSeenSequence: number;
  readonly lastAppliedAt: string | null;
  readonly asOf: string | null;
  readonly bufferedEvents: number;
}

/** The freshness metadata of ONE stream (R7: as_of, per-source watermark) — null when the stream is unknown. */
export async function getStreamFreshness(sql: postgres.Sql, addr: StreamAddress): Promise<StreamFreshness | null> {
  assertProjectionIdentity(addr.projection);
  assertSourceName(addr.sourceName);
  assertSourceStream(addr.sourceStream);
  const rows = await sql`
    SELECT c.stream_state, c.baseline_attached, c.last_applied_sequence, c.highest_seen_sequence, c.last_applied_at, c.as_of,
           (SELECT count(*) FROM projection_gap_buffer b
             WHERE b.projection_name = c.projection_name AND b.projection_version = c.projection_version
               AND b.source_name = c.source_name AND b.source_stream = c.source_stream)::text AS buffered
    FROM projection_checkpoints c
    WHERE c.projection_name = ${addr.projection.name} AND c.projection_version = ${addr.projection.version}
      AND c.source_name = ${addr.sourceName} AND c.source_stream = ${addr.sourceStream}
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    state: String(r.stream_state) as StreamState,
    baselineAttached: Boolean(r.baseline_attached),
    appliedWatermark: num(r.last_applied_sequence),
    highestSeenSequence: num(r.highest_seen_sequence),
    lastAppliedAt: iso(r.last_applied_at),
    asOf: iso(r.as_of),
    bufferedEvents: num(r.buffered),
  };
}
