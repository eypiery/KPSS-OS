/**
 * @fileoverview PostgreSQL scheduler-state store (W11-P, WAVE11 D-W11-1).
 *
 * Reads and writes ONLY `settings_refresh_schedule`, the
 * compatibility-windowed home of the nightly-scheduler refresh markers. The old
 * `settings.last_refresh_*` columns are neither read nor written here or
 * anywhere else in the runtime. The `settings` table is consulted only for
 * provisioning (a schedule exists only for a user with a settings row), never
 * for marker values.
 *
 * Semantics are those of the former single-table implementation: a marker
 * write for an unprovisioned user is a no-op and creates no row; a provisioned
 * user without a schedule row reads as all-null markers; candidate selection
 * keeps the exact CTE ordering (attempt ASC NULLS FIRST, user_id ASC).
 */

import type postgres from "postgres";
import type { SettingsRefreshCandidatesRequest } from "@kpss/contracts";
import type { ISettingsRefreshScheduleRepository, SettingsRefreshMarkers } from "../domain/types.js";

/** Either the pool or an open transaction (postgres.js `TransactionSql`). */
type SqlExecutor = postgres.Sql | postgres.TransactionSql;

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "");
}

function toMarkers(row: { last_refresh_date: unknown; last_refresh_attempt_at: unknown }): SettingsRefreshMarkers {
  return {
    lastRefreshDate: row.last_refresh_date == null ? null : String(row.last_refresh_date),
    lastRefreshAttemptAt: row.last_refresh_attempt_at == null ? null : toIsoString(row.last_refresh_attempt_at),
  };
}

export class PostgresRefreshScheduleRepository implements ISettingsRefreshScheduleRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async getRefreshMarkers(userId: string): Promise<SettingsRefreshMarkers | null> {
    return this.readMarkers(userId, this.sql);
  }

  /**
   * Markers of one provisioned user through `executor` (pool or transaction);
   * null when the user has no settings row.
   */
  async readMarkers(userId: string, executor: SqlExecutor): Promise<SettingsRefreshMarkers | null> {
    const rows = await (executor as postgres.Sql)<
      { last_refresh_date: string | null; last_refresh_attempt_at: unknown }[]
    >`
      SELECT r.last_refresh_date::text AS last_refresh_date, r.last_refresh_attempt_at
      FROM settings s
      LEFT JOIN settings_refresh_schedule r ON r.user_id = s.user_id
      WHERE s.user_id = ${userId}::uuid
      LIMIT 1
    `;
    if (rows.length === 0) return null;
    return toMarkers(rows[0]);
  }

  async markRefreshAttempt(userId: string): Promise<void> {
    await this.sql`
      INSERT INTO settings_refresh_schedule (user_id, last_refresh_attempt_at)
      SELECT s.user_id, NOW() FROM settings s WHERE s.user_id = ${userId}::uuid
      ON CONFLICT (user_id) DO UPDATE SET last_refresh_attempt_at = EXCLUDED.last_refresh_attempt_at
    `;
  }

  async markRefreshSuccess(userId: string, date: string): Promise<void> {
    await this.sql`
      INSERT INTO settings_refresh_schedule (user_id, last_refresh_date)
      SELECT s.user_id, ${date}::date FROM settings s WHERE s.user_id = ${userId}::uuid
      ON CONFLICT (user_id) DO UPDATE SET last_refresh_date = EXCLUDED.last_refresh_date
    `;
  }

  /**
   * Backup restore: replace the user's markers (both values, nulls included)
   * inside the caller's transaction, right after the settings row was upserted.
   */
  async restoreMarkers(userId: string, markers: SettingsRefreshMarkers, tx: SqlExecutor): Promise<void> {
    await (tx as postgres.Sql)`
      INSERT INTO settings_refresh_schedule (user_id, last_refresh_date, last_refresh_attempt_at)
      VALUES (${userId}::uuid, ${markers.lastRefreshDate ?? null}, ${markers.lastRefreshAttemptAt ?? null})
      ON CONFLICT (user_id) DO UPDATE SET
        last_refresh_date = EXCLUDED.last_refresh_date,
        last_refresh_attempt_at = EXCLUDED.last_refresh_attempt_at
    `;
  }

  /**
   * A settings row was just provisioned for `userId` (inside `tx`): any
   * schedule row left behind by an earlier, deleted settings row is an orphan
   * and is discarded, so a new user starts with null markers exactly as a new
   * row of the former single table did.
   */
  async discardOrphanedSchedule(userId: string, tx: SqlExecutor): Promise<void> {
    await (tx as postgres.Sql)`
      DELETE FROM settings_refresh_schedule WHERE user_id = ${userId}::uuid
    `;
  }

  async getRefreshCandidates(input: SettingsRefreshCandidatesRequest): Promise<string[]> {
    const { today, priorityUserIds, priorityLimit, totalLimit } = input;
    const pool = [...new Set(priorityUserIds)];

    const rows = await this.sql<{ userId: string }[]>`
      WITH priority AS (
        SELECT unnest(${pool}::uuid[]) AS user_id
      ),
      provisioned AS (
        SELECT s.user_id, r.last_refresh_date, r.last_refresh_attempt_at
        FROM settings s
        LEFT JOIN settings_refresh_schedule r ON r.user_id = s.user_id
      ),
      priority_selected AS (
        SELECT c.user_id, c.last_refresh_attempt_at
        FROM provisioned c
        JOIN priority p ON p.user_id = c.user_id
        ORDER BY c.last_refresh_attempt_at ASC NULLS FIRST, c.user_id ASC
        LIMIT least(${priorityLimit}::int, ${totalLimit}::int)
      ),
      remaining AS (
        SELECT c.user_id
        FROM provisioned c
        WHERE c.user_id NOT IN (SELECT user_id FROM priority_selected)
          AND (
            EXISTS (SELECT 1 FROM priority p2 WHERE p2.user_id = c.user_id)
            OR c.last_refresh_date IS NULL
            OR c.last_refresh_date < ${today}::date
          )
        ORDER BY c.last_refresh_attempt_at ASC NULLS FIRST, c.user_id ASC
        LIMIT greatest(${totalLimit}::int - (SELECT count(*)::int FROM priority_selected), 0)
      )
      SELECT user_id AS "userId" FROM priority_selected
      UNION ALL
      SELECT user_id AS "userId" FROM remaining
    `;
    return rows.map((r) => r.userId);
  }
}
