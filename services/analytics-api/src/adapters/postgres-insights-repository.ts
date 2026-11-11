import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import {
  INSIGHT_SNAPSHOT_MAX_LIMIT,
  isInsightSnapshotLimit,
  isInsightSnapshotResponse,
  type CreateInsightInput,
  type InsightDto,
  type InsightLiveState,
  type InsightSeverity,
  type InsightSnapshotRequest,
  type InsightSnapshotResponse,
  type InsightStatus,
  type InsightType,
  type InsightsBackupDto,
  type InsightsImportRequest,
  type InsightsImportResponse,
} from "@kpss/contracts";
import type {
  IInsightSnapshotSource,
  IInsightsRepository,
  InsightListOptions,
  InsightMutationOptions,
} from "../domain/types.js";
import { INSIGHTS_CAUSAL_STREAM } from "../domain/types.js";
import {
  decodeInsightSnapshotCursor,
  encodeInsightSnapshotCursor,
  InsightSnapshotStaleError,
} from "../domain/insight-snapshot.js";
import { createInsightOwnershipConflictError } from "../domain/insight-import.js";
import { createRootAnalyticsEventContext, type AnalyticsEventContext } from "../events/event-write-context.js";
import { emitInsightChanges, idsOf } from "../events/insight-change-emitter.js";
import {
  INSIGHT_ORDER_CREATED_AT_SQL,
  INSIGHT_STATE_COLUMNS_SQL,
  insightStateFromRow,
  readInsightStatesByIds,
  type InsightStateRow,
} from "../events/insight-state.js";
import { readInsightStreamSequence } from "../events/insight-stream.js";

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? new Date().toISOString());
}

function mapInsightRow(row: Record<string, unknown>): InsightDto {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    type: String(row.type) as InsightType,
    severity: String(row.severity) as InsightSeverity,
    title: String(row.title),
    body: String(row.body),
    subjectId: row.subject_id ? String(row.subject_id) : null,
    topicId: row.topic_id ? String(row.topic_id) : null,
    status: (String(row.status) as InsightStatus) ?? "aktif",
    ruleKey: String(row.rule_key),
    dedupeKey: String(row.dedupe_key),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

/** W4-N — the lineage a write stamps its events with; without one the write is its own root operation. */
function eventContextOf(options?: InsightMutationOptions): AnalyticsEventContext {
  return options?.eventContext ?? createRootAnalyticsEventContext();
}

/**
 * W4-N — read the wire states (the "before" of a write) of rows the caller has just LOCKED with `SELECT … FOR UPDATE`.
 * Under READ COMMITTED this later plain read sees exactly the locked (latest committed) versions, and nobody else can
 * change them until the transaction ends — so the emitter's before / after comparison is race-free.
 */
async function lockedInsightStates(
  tx: postgres.TransactionSql,
  userId: string,
  lockedRows: readonly Readonly<Record<string, unknown>>[],
): Promise<Map<string, InsightLiveState>> {
  return readInsightStatesByIds(tx, userId, idsOf(lockedRows));
}

/**
 * INSIGHTS-CUTOVER-A persistence of the `insights` table.
 *
 * W4-N (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2) — every insight write runs in ONE transaction and emits
 * `insight.changed` v1 for exactly the insights whose wire state changed (events/insight-change-emitter.ts): the row
 * locks are taken first (`FOR UPDATE`), the changed / removed id sets come from the changing statements themselves
 * (`RETURNING`; a removed insight is emitted as a tombstone, §6), and the learner's stream lock is taken last.
 */
export class PostgresInsightsRepository implements IInsightsRepository, IInsightSnapshotSource {
  constructor(private readonly sql: postgres.Sql) {}

  async listActiveInsights(userId: string): Promise<InsightDto[]> {
    const rows = await this.sql`
      SELECT *
      FROM insights
      WHERE user_id = ${userId}::uuid AND status = 'aktif'
      ORDER BY
        CASE severity WHEN 'kritik' THEN 3 WHEN 'uyari' THEN 2 ELSE 1 END DESC,
        created_at DESC
    `;
    return rows.map(mapInsightRow);
  }

  async listInsights(userId: string, options?: InsightListOptions): Promise<InsightDto[]> {
    const limit = Math.min(500, Math.max(1, options?.limit ?? 50));
    const status = options?.status ?? null;
    const from = options?.from ?? null;
    const to = options?.to ?? null;

    const rows = options?.orderBySeverity
      ? await this.sql`
          SELECT * FROM insights
          WHERE user_id = ${userId}::uuid
            AND (${status}::text IS NULL OR status = ${status})
            AND (${from}::text IS NULL OR created_at::date >= ${from}::date)
            AND (${to}::text IS NULL OR created_at::date <= ${to}::date)
          ORDER BY CASE severity WHEN 'kritik' THEN 3 WHEN 'uyari' THEN 2 ELSE 1 END DESC, created_at DESC
          LIMIT ${limit}
        `
      : await this.sql`
          SELECT * FROM insights
          WHERE user_id = ${userId}::uuid
            AND (${status}::text IS NULL OR status = ${status})
            AND (${from}::text IS NULL OR created_at::date >= ${from}::date)
            AND (${to}::text IS NULL OR created_at::date <= ${to}::date)
          ORDER BY created_at DESC
          LIMIT ${limit}
        `;
    return rows.map(mapInsightRow);
  }

  async getInsight(userId: string, id: string): Promise<InsightDto | null> {
    const rows = await this.sql`
      SELECT *
      FROM insights
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
      LIMIT 1
    `;
    if (rows.length === 0) return null;
    return mapInsightRow(rows[0]);
  }

  async createInsight(userId: string, input: CreateInsightInput, options?: InsightMutationOptions): Promise<InsightDto> {
    const id = input.id ?? randomUUID();
    const context = eventContextOf(options);
    return this.sql.begin(async (tx) => {
      const [row] = await tx`
        INSERT INTO insights (
          id, user_id, type, severity, title, body, subject_id, topic_id, status, rule_key, dedupe_key, created_at, updated_at
        ) VALUES (
          ${id}::uuid,
          ${userId}::uuid,
          ${input.type},
          ${input.severity},
          ${input.title},
          ${input.body},
          ${input.subjectId ? String(input.subjectId) : null},
          ${input.topicId ? String(input.topicId) : null},
          ${input.status ?? "aktif"},
          ${input.ruleKey},
          ${input.dedupeKey},
          ${input.createdAt ? new Date(input.createdAt) : new Date()},
          ${input.updatedAt ? new Date(input.updatedAt) : new Date()}
        )
        RETURNING *
      `;
      // W4-N — a brand-new insight: one live event.
      await emitInsightChanges(tx, { userId, changedInsightIds: idsOf([row]), context });
      return mapInsightRow(row);
    });
  }

  async upsertInsight(userId: string, input: CreateInsightInput, options?: InsightMutationOptions): Promise<InsightDto> {
    const id = input.id ?? randomUUID();
    const context = eventContextOf(options);
    return this.sql.begin(async (tx) => {
      // W4-N — lock the row this upsert may update (same learner + dedupe key); its wire state is the "before".
      const locked = await tx<{ id: string }[]>`
        SELECT id::text AS id FROM insights
        WHERE user_id = ${userId}::uuid AND dedupe_key = ${input.dedupeKey}
        FOR UPDATE
      `;
      const before = await lockedInsightStates(tx, userId, locked);
      const [row] = await tx`
        INSERT INTO insights (
          id, user_id, type, severity, title, body, subject_id, topic_id, status, rule_key, dedupe_key, created_at, updated_at
        ) VALUES (
          ${id}::uuid,
          ${userId}::uuid,
          ${input.type},
          ${input.severity},
          ${input.title},
          ${input.body},
          ${input.subjectId ? String(input.subjectId) : null},
          ${input.topicId ? String(input.topicId) : null},
          ${input.status ?? "aktif"},
          ${input.ruleKey},
          ${input.dedupeKey},
          ${input.createdAt ? new Date(input.createdAt) : new Date()},
          ${input.updatedAt ? new Date(input.updatedAt) : new Date()}
        )
        ON CONFLICT (user_id, dedupe_key) DO UPDATE SET
          title = EXCLUDED.title,
          body = EXCLUDED.body,
          severity = EXCLUDED.severity,
          type = EXCLUDED.type,
          status = EXCLUDED.status,
          subject_id = EXCLUDED.subject_id,
          topic_id = EXCLUDED.topic_id,
          updated_at = NOW()
        RETURNING *
      `;
      // W4-N — an event only when the insight is new or its wire state really changed.
      await emitInsightChanges(tx, { userId, before, changedInsightIds: idsOf([row]), context });
      return mapInsightRow(row);
    });
  }

  async batchUpsertInsights(
    userId: string,
    inputs: CreateInsightInput[],
    options?: InsightMutationOptions,
  ): Promise<{ created: number; skipped: number }> {
    if (inputs.length === 0) {
      return { created: 0, skipped: 0 };
    }

    let created = 0;
    let skipped = 0;
    const context = eventContextOf(options);

    await this.sql.begin(async (tx) => {
      const inserted: string[] = [];
      for (const input of inputs) {
        const id = input.id ?? randomUUID();
        const rows = await tx`
          INSERT INTO insights (
            id, user_id, type, severity, title, body, subject_id, topic_id, status, rule_key, dedupe_key, created_at, updated_at
          ) VALUES (
            ${id}::uuid,
            ${userId}::uuid,
            ${input.type},
            ${input.severity},
            ${input.title},
            ${input.body},
            ${input.subjectId ? String(input.subjectId) : null},
            ${input.topicId ? String(input.topicId) : null},
            ${input.status ?? "aktif"},
            ${input.ruleKey},
            ${input.dedupeKey},
            ${input.createdAt ? new Date(input.createdAt) : new Date()},
            ${input.updatedAt ? new Date(input.updatedAt) : new Date()}
          )
          ON CONFLICT (user_id, dedupe_key) DO NOTHING
          RETURNING id
        `;
        if (rows.length > 0) {
          created++;
          inserted.push(...idsOf(rows));
        } else {
          skipped++;
        }
      }
      // W4-N — one live event per insight actually inserted (an existing dedupe key is left untouched: no event).
      await emitInsightChanges(tx, { userId, changedInsightIds: inserted, context });
    });

    return { created, skipped };
  }

  async reconcileInsights(
    userId: string,
    input: { signals: CreateInsightInput[]; evaluatedTopicIds: string[] },
    options?: InsightMutationOptions,
  ): Promise<{ created: number; resolved: number }> {
    const triggered = new Set(input.signals.map((s) => s.dedupeKey));
    const evaluated = new Set(input.evaluatedTopicIds);
    const context = eventContextOf(options);
    let created = 0;
    let resolved = 0;

    await this.sql.begin(async (tx) => {
      // W4-N — the active rows are LOCKED (FOR UPDATE re-checks `status = 'aktif'` on the latest committed version), so
      // neither the resolve set nor the "before" states can be changed by a concurrent mark-read / archive meanwhile.
      const active = await tx<
        { id: string; dedupe_key: string; rule_key: string; topic_id: string | null }[]
      >`
        SELECT id::text AS id, dedupe_key, rule_key, topic_id
        FROM insights
        WHERE user_id = ${userId}::uuid AND status = 'aktif'
        FOR UPDATE
      `;
      const before = await lockedInsightStates(tx, userId, active);
      const changed: string[] = [];

      const idsToResolve = active
        .filter((a) => {
          // R9 exception: an active R1 insight for a topic NOT re-evaluated
          // tonight is left alone (its last evaluation still stands).
          if (a.rule_key === "R1" && a.topic_id && !evaluated.has(a.topic_id)) return false;
          return !triggered.has(a.dedupe_key);
        })
        .map((a) => a.id);

      if (idsToResolve.length > 0) {
        const done = await tx`
          UPDATE insights SET status = 'cozuldu', updated_at = NOW()
          WHERE user_id = ${userId}::uuid AND id::text = ANY(${idsToResolve})
          RETURNING id
        `;
        resolved = done.length;
        changed.push(...idsOf(done));
      }

      for (const s of input.signals) {
        const id = s.id ?? randomUUID();
        const rows = await tx`
          INSERT INTO insights (
            id, user_id, type, severity, title, body, subject_id, topic_id, status, rule_key, dedupe_key
          ) VALUES (
            ${id}::uuid, ${userId}::uuid, ${s.type}, ${s.severity}, ${s.title}, ${s.body},
            ${s.subjectId ? String(s.subjectId) : null},
            ${s.topicId ? String(s.topicId) : null},
            ${s.status ?? "aktif"}, ${s.ruleKey}, ${s.dedupeKey}
          )
          ON CONFLICT (user_id, dedupe_key) DO NOTHING
          RETURNING id
        `;
        if (rows.length > 0) created++;
        changed.push(...idsOf(rows));
      }

      // W4-N — exactly the rows THIS reconcile changed: each resolved insight (aktif -> cozuldu) and each inserted
      // signal; a re-derived signal whose dedupe key already exists is left untouched and emits nothing.
      await emitInsightChanges(tx, { userId, before, changedInsightIds: changed, context });
    });

    return { created, resolved };
  }

  async markInsightRead(userId: string, id: string, now?: Date, options?: InsightMutationOptions): Promise<boolean> {
    return this.setInsightStatus(userId, id, "okundu", now ?? new Date(), options);
  }

  async archiveInsight(userId: string, id: string, now?: Date, options?: InsightMutationOptions): Promise<boolean> {
    return this.setInsightStatus(userId, id, "arsiv", now ?? new Date(), options);
  }

  /** W4-N — mark-read / archive: lock, update, emit only when the wire state changed (not when already in `status`). */
  private async setInsightStatus(
    userId: string,
    id: string,
    status: InsightStatus,
    now: Date,
    options?: InsightMutationOptions,
  ): Promise<boolean> {
    const context = eventContextOf(options);
    return this.sql.begin(async (tx) => {
      const locked = await tx<{ id: string }[]>`
        SELECT id::text AS id FROM insights
        WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
        FOR UPDATE
      `;
      const before = await lockedInsightStates(tx, userId, locked);
      const updated = await tx<{ id: string }[]>`
        UPDATE insights
        SET status = ${status}, updated_at = ${now}
        WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
        RETURNING id::text AS id
      `;
      const events = await emitInsightChanges(tx, { userId, before, changedInsightIds: idsOf(updated), context });
      options?.causal?.recordEvents(INSIGHTS_CAUSAL_STREAM, events);
      return updated.length > 0;
    });
  }

  async resolveInsights(userId: string, ids: string[], options?: InsightMutationOptions): Promise<number> {
    if (ids.length === 0) return 0;
    const context = eventContextOf(options);
    return this.sql.begin(async (tx) => {
      const locked = await tx<{ id: string }[]>`
        SELECT id::text AS id FROM insights
        WHERE user_id = ${userId}::uuid AND id::text = ANY(${ids})
        FOR UPDATE
      `;
      const before = await lockedInsightStates(tx, userId, locked);
      const updated = await tx<{ id: string }[]>`
        UPDATE insights
        SET status = 'cozuldu', updated_at = NOW()
        WHERE user_id = ${userId}::uuid AND id::text = ANY(${ids})
        RETURNING id::text AS id
      `;
      await emitInsightChanges(tx, { userId, before, changedInsightIds: idsOf(updated), context });
      return updated.length;
    });
  }

  async exportBackup(userId: string): Promise<InsightsBackupDto> {
    const rows = await this.sql`
      SELECT *
      FROM insights
      WHERE user_id = ${userId}::uuid
      ORDER BY created_at ASC
    `;
    return {
      userId,
      exportedAt: new Date().toISOString(),
      insights: rows.map(mapInsightRow),
    };
  }

  async importBackup(
    userId: string,
    data: InsightsImportRequest,
    options?: InsightMutationOptions,
  ): Promise<InsightsImportResponse> {
    let count = 0;
    const context = eventContextOf(options);
    await this.sql.begin(async (tx) => {
      // 1. Delete existing for user. W4-N (lessons (h)/(i)) — the replaced insights and their "before" wire states are
      // exactly what THIS delete removed (RETURNING), never an earlier SELECT: under READ COMMITTED an insight a
      // concurrent writer committed in between would otherwise vanish without an event.
      const previousRows = (await tx.unsafe(
        `DELETE FROM insights WHERE user_id = $1::uuid RETURNING ${INSIGHT_STATE_COLUMNS_SQL}`,
        [userId],
      )) as unknown as InsightStateRow[];
      const before = new Map<string, InsightLiveState>();
      for (const row of previousRows) {
        const state = insightStateFromRow(row);
        before.set(state.insightId, state);
      }
      const written: string[] = [];

      // 2. Insert rows
      if (data.insights && data.insights.length > 0) {
        for (const ins of data.insights) {
          const id = ins.id ?? randomUUID();
          const createdAt = ins.createdAt ? new Date(ins.createdAt) : new Date();
          const updatedAt = ins.updatedAt ? new Date(ins.updatedAt) : new Date();
          // W4-N OWNER IMMUTABILITY (§6, domain/insight-import.ts): the upsert never changes an existing row's OWNER. It
          // used to take another learner's insight over (`user_id = EXCLUDED.user_id`), rewriting their data. This
          // learner's own rows were deleted above, so a conflict here is either another learner's row — which updates
          // nothing and rejects the WHOLE import (409 INSIGHT_OWNERSHIP_CONFLICT; the transaction rolls back) — or an id
          // repeated inside this import, which overwrites this learner's own row.
          const upserted = await tx`
            INSERT INTO insights (
              id, user_id, type, severity, title, body, subject_id, topic_id, status, rule_key, dedupe_key, created_at, updated_at
            ) VALUES (
              ${id}::uuid,
              ${userId}::uuid,
              ${ins.type},
              ${ins.severity},
              ${ins.title},
              ${ins.body},
              ${ins.subjectId ? String(ins.subjectId) : null},
              ${ins.topicId ? String(ins.topicId) : null},
              ${ins.status ?? "aktif"},
              ${ins.ruleKey},
              ${ins.dedupeKey},
              ${createdAt},
              ${updatedAt}
            )
            ON CONFLICT (id) DO UPDATE SET
              type = EXCLUDED.type,
              severity = EXCLUDED.severity,
              title = EXCLUDED.title,
              body = EXCLUDED.body,
              subject_id = EXCLUDED.subject_id,
              topic_id = EXCLUDED.topic_id,
              status = EXCLUDED.status,
              rule_key = EXCLUDED.rule_key,
              dedupe_key = EXCLUDED.dedupe_key,
              updated_at = EXCLUDED.updated_at
            WHERE insights.user_id = EXCLUDED.user_id
            RETURNING id::text AS id
          `;
          if (upserted.length !== 1) throw createInsightOwnershipConflictError();
          written.push(...idsOf(upserted));
          count++;
        }
      }

      // 3. W4-N — events on the importer's stream only (no other learner's row can be touched any more): one live event
      // per insight the restore wrote whose wire state differs from what it replaced (an insight written back unchanged
      // emits nothing), and one TOMBSTONE (§6) for exactly every row the DELETE above removed and the restore did not
      // write back.
      const writtenSet = new Set(written);
      await emitInsightChanges(tx, {
        userId,
        before,
        changedInsightIds: written,
        removedInsightIds: [...before.keys()].filter((id) => !writtenSet.has(id)),
        context,
      });
    });

    return {
      success: true,
      counts: {
        insights: count,
      },
    };
  }

  // ==========================================================================
  // W4-N — SOURCE SNAPSHOT (`analytics.getInsightSnapshot` v1, §R10)
  // ==========================================================================

  async getInsightSnapshot(request: InsightSnapshotRequest): Promise<InsightSnapshotResponse> {
    const userId = request.userId.toLowerCase();
    if (request.limit !== undefined && !isInsightSnapshotLimit(request.limit)) {
      throw new Error("getInsightSnapshot: limit must be an integer within the snapshot bounds");
    }
    const limit = request.limit ?? INSIGHT_SNAPSHOT_MAX_LIMIT;
    // Strictly parse AND user-bind the cursor before touching the database.
    const cursor = request.cursor === undefined ? null : decodeInsightSnapshotCursor(request.cursor, userId);

    // Each page is ONE REPEATABLE READ READ ONLY transaction: the watermark W and the page rows come from the SAME MVCC
    // snapshot. The learner insight stream commits atomically with every insight write, so every change visible here
    // has sequence <= W and every later one has sequence > W.
    return this.sql.begin("isolation level repeatable read read only", async (tx) => {
      const w = await readInsightStreamSequence(tx, userId);
      if (cursor !== null && cursor.w !== w) {
        // The stream moved since the snapshot began: never stitch pages from different states.
        throw new InsightSnapshotStaleError();
      }

      // Every insight of the learner (all statuses); keyset order: the clamped wire `createdAt` DESC, `id` ASC — the
      // SAME clamp as the wire value (insight-state.ts), so page order, payload and cursor agree. The cursor's
      // microsecond `createdAt` is bound as TEXT and cast in SQL (W4-M §6 D4: a timestamptz-typed parameter would go
      // through postgres.js's Date serializer and lose its microseconds).
      const rows = (
        cursor === null
          ? await tx.unsafe(
              `SELECT ${INSIGHT_STATE_COLUMNS_SQL} FROM insights
               WHERE user_id = $1::uuid
               ORDER BY ${INSIGHT_ORDER_CREATED_AT_SQL} DESC, id ASC
               LIMIT $2`,
              [userId, limit + 1],
            )
          : await tx.unsafe(
              `SELECT ${INSIGHT_STATE_COLUMNS_SQL} FROM insights
               WHERE user_id = $1::uuid
                 AND (
                   ${INSIGHT_ORDER_CREATED_AT_SQL} < $3::text::timestamptz
                   OR (${INSIGHT_ORDER_CREATED_AT_SQL} = $3::text::timestamptz AND id > $4::uuid)
                 )
               ORDER BY ${INSIGHT_ORDER_CREATED_AT_SQL} DESC, id ASC
               LIMIT $2`,
              [userId, limit + 1, cursor.afterCreatedAt, cursor.afterInsightId],
            )
      ) as unknown as InsightStateRow[];

      const insights = rows.slice(0, limit).map(insightStateFromRow);
      const last = insights[insights.length - 1];
      const nextCursor =
        rows.length > limit && last
          ? encodeInsightSnapshotCursor({ userId, afterCreatedAt: last.createdAt, afterInsightId: last.insightId, w })
          : null;

      const response: InsightSnapshotResponse = { userId, streamSequence: w, insights, nextCursor };
      if (!isInsightSnapshotResponse(response)) {
        // Fail closed — never emit a page the neutral contract cannot represent.
        throw new Error("getInsightSnapshot: insight state is not representable under snapshot contract v1");
      }
      return response;
    });
  }
}

export function createPostgresInsightsRepository(sql: postgres.Sql): PostgresInsightsRepository {
  return new PostgresInsightsRepository(sql);
}
