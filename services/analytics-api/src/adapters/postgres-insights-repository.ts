import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import type {

  CreateInsightInput,
  InsightDto,
  InsightSeverity,
  InsightStatus,
  InsightType,
  InsightsBackupDto,
  InsightsImportRequest,
  InsightsImportResponse,
} from "@kpss/contracts";
import type { IInsightsRepository, InsightListOptions } from "../domain/types.js";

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

export class PostgresInsightsRepository implements IInsightsRepository {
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

  async createInsight(userId: string, input: CreateInsightInput): Promise<InsightDto> {
    const id = input.id ?? randomUUID();
    const [row] = await this.sql`
      INSERT INTO insights (
        id, user_id, type, severity, title, body, subject_id, topic_id, status, rule_key, dedupe_key, created_at, updated_at
      ) VALUES (
        ${id}::uuid,
        ${userId}::uuid,
        ${input.type},
        ${input.severity},
        ${input.title},
        ${input.body},
        ${input.subjectId ? String(input.subjectId) : null}::uuid,
        ${input.topicId ? String(input.topicId) : null}::uuid,
        ${input.status ?? "aktif"},
        ${input.ruleKey},
        ${input.dedupeKey},
        ${input.createdAt ? new Date(input.createdAt) : new Date()},
        ${input.updatedAt ? new Date(input.updatedAt) : new Date()}
      )
      RETURNING *
    `;
    return mapInsightRow(row);
  }

  async upsertInsight(userId: string, input: CreateInsightInput): Promise<InsightDto> {
    const id = input.id ?? randomUUID();
    const [row] = await this.sql`
      INSERT INTO insights (
        id, user_id, type, severity, title, body, subject_id, topic_id, status, rule_key, dedupe_key, created_at, updated_at
      ) VALUES (
        ${id}::uuid,
        ${userId}::uuid,
        ${input.type},
        ${input.severity},
        ${input.title},
        ${input.body},
        ${input.subjectId ? String(input.subjectId) : null}::uuid,
        ${input.topicId ? String(input.topicId) : null}::uuid,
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
    return mapInsightRow(row);
  }

  async batchUpsertInsights(
    userId: string,
    inputs: CreateInsightInput[],
  ): Promise<{ created: number; skipped: number }> {
    if (inputs.length === 0) {
      return { created: 0, skipped: 0 };
    }

    let created = 0;
    let skipped = 0;

    await this.sql.begin(async (tx) => {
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
            ${input.subjectId ? String(input.subjectId) : null}::uuid,
            ${input.topicId ? String(input.topicId) : null}::uuid,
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
        } else {
          skipped++;
        }
      }
    });

    return { created, skipped };
  }


  async reconcileInsights(
    userId: string,
    input: { signals: CreateInsightInput[]; evaluatedTopicIds: string[] },
  ): Promise<{ created: number; resolved: number }> {
    const triggered = new Set(input.signals.map((s) => s.dedupeKey));
    const evaluated = new Set(input.evaluatedTopicIds);
    let created = 0;
    let resolved = 0;

    await this.sql.begin(async (tx) => {
      const active = await tx<
        { id: string; dedupe_key: string; rule_key: string; topic_id: string | null }[]
      >`
        SELECT id, dedupe_key, rule_key, topic_id
        FROM insights
        WHERE user_id = ${userId}::uuid AND status = 'aktif'
      `;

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
      }

      for (const s of input.signals) {
        const id = s.id ?? randomUUID();
        const rows = await tx`
          INSERT INTO insights (
            id, user_id, type, severity, title, body, subject_id, topic_id, status, rule_key, dedupe_key
          ) VALUES (
            ${id}::uuid, ${userId}::uuid, ${s.type}, ${s.severity}, ${s.title}, ${s.body},
            ${s.subjectId ? String(s.subjectId) : null}::uuid,
            ${s.topicId ? String(s.topicId) : null}::uuid,
            ${s.status ?? "aktif"}, ${s.ruleKey}, ${s.dedupeKey}
          )
          ON CONFLICT (user_id, dedupe_key) DO NOTHING
          RETURNING id
        `;
        if (rows.length > 0) created++;
      }
    });

    return { created, resolved };
  }

  async markInsightRead(userId: string, id: string, now?: Date): Promise<boolean> {
    const updated = await this.sql`
      UPDATE insights
      SET status = 'okundu', updated_at = ${now ?? new Date()}
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
      RETURNING id
    `;
    return updated.length > 0;
  }

  async archiveInsight(userId: string, id: string, now?: Date): Promise<boolean> {
    const updated = await this.sql`
      UPDATE insights
      SET status = 'arsiv', updated_at = ${now ?? new Date()}
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
      RETURNING id
    `;
    return updated.length > 0;
  }

  async resolveInsights(userId: string, ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    const updated = await this.sql`
      UPDATE insights
      SET status = 'cozuldu', updated_at = NOW()
      WHERE user_id = ${userId}::uuid AND id::text = ANY(${ids})
      RETURNING id
    `;
    return updated.length;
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

  async importBackup(userId: string, data: InsightsImportRequest): Promise<InsightsImportResponse> {
    let count = 0;
    await this.sql.begin(async (tx) => {
      // 1. Delete existing for user
      await tx`DELETE FROM insights WHERE user_id = ${userId}::uuid`;

      // 2. Insert rows
      if (data.insights && data.insights.length > 0) {
        for (const ins of data.insights) {
          const id = ins.id ?? randomUUID();
          await tx`
            INSERT INTO insights (
              id, user_id, type, severity, title, body, subject_id, topic_id, status, rule_key, dedupe_key, created_at, updated_at
            ) VALUES (
              ${id}::uuid,
              ${userId}::uuid,
              ${ins.type},
              ${ins.severity},
              ${ins.title},
              ${ins.body},
              ${ins.subjectId ? String(ins.subjectId) : null}::uuid,
              ${ins.topicId ? String(ins.topicId) : null}::uuid,
              ${ins.status ?? "aktif"},
              ${ins.ruleKey},
              ${ins.dedupeKey},
              ${ins.createdAt ? new Date(ins.createdAt) : new Date()},
              ${ins.updatedAt ? new Date(ins.updatedAt) : new Date()}
            )

            ON CONFLICT (id) DO UPDATE SET
              user_id = EXCLUDED.user_id,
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
          `;
          count++;
        }
      }
    });

    return {
      success: true,
      counts: {
        insights: count,
      },
    };
  }
}

export function createPostgresInsightsRepository(sql: postgres.Sql): IInsightsRepository {
  return new PostgresInsightsRepository(sql);
}
