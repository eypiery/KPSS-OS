/**
 * W8-X — deterministic captures and digests for `learnerHome` (`withRelay` vs `controlWithoutRelay`) and
 * `relayDisabled.legacyOutputs` (`withRelay` vs `withoutRelay`).
 *
 * Independent DB runs generate fresh `program_days.id` / `tasks.id` UUIDs and `NOW()` timestamps, so both captures
 * apply W8-L's `LEGACY_PLANNER_NORMALIZATION` id-aliasing (`day:<date>`, `task:<date>:<sort_order>:<carry depth>`) and
 * timestamp masking before computing canonical sha256 digests. Any unmasked UUID other than the learner's own `userId`
 * fails closed.
 */

import { createHash } from "node:crypto";
import type postgres from "postgres";
import {
  LEGACY_PLANNER_NORMALIZATION,
  buildLegacyPlannerAliases,
  canonicalJson,
  legacyPlannerInstant,
  type Json,
  type JsonObject,
} from "../../../../services/planner-api/src/__tests__/support/legacy-planner-capture.js";
import type { NodeStack } from "./node-stack";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?$/;

const RANGE_FROM = "2026-07-01";
const RANGE_TO = "2026-10-31";

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

async function aliasesForUser(sql: postgres.Sql, userId: string): Promise<Map<string, string>> {
  const days = await sql<{ id: string; date: string }[]>`
    SELECT id::text AS id, date::text AS date FROM program_days WHERE user_id = ${userId}::uuid
  `;
  const tasks = await sql<{ id: string; program_day_id: string; carried_from_task_id: string | null; sort_order: number }[]>`
    SELECT id::text AS id, program_day_id::text AS program_day_id, carried_from_task_id::text AS carried_from_task_id, sort_order
    FROM tasks WHERE user_id = ${userId}::uuid
  `;
  return buildLegacyPlannerAliases({
    program_days: days.map((d) => ({ id: d.id, date: d.date })),
    tasks: tasks.map((t) => ({
      id: t.id,
      program_day_id: t.program_day_id,
      carried_from_task_id: t.carried_from_task_id,
      sort_order: Number(t.sort_order),
    })),
  });
}

function assertOnlyLearnerUuid(node: unknown, userId: string, where: string): void {
  if (typeof node === "string") {
    // Attributed learners carry their deterministic BaselineTarget preparationId on learner-home; keep it raw so
    // digest comparison still catches drift while failing closed on any other unmasked UUID.
    if (where === `learner-home(${userId}).preparationId`) return;
    if (UUID_RE.test(node) && node.toLowerCase() !== userId.toLowerCase()) {
      throw new Error(`W8-X capture: unmasked uuid ${node} at ${where}`);
    }
    return;
  }
  if (Array.isArray(node)) node.forEach((child, i) => assertOnlyLearnerUuid(child, userId, `${where}[${i}]`));
  else if (node !== null && typeof node === "object") {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) assertOnlyLearnerUuid(v, userId, `${where}.${k}`);
  }
}

function normalizeLearnerHomeBody(body: unknown, aliases: Map<string, string>): unknown {
  const walk = (value: unknown, key: string | null, parentKey: string | null, depth: number): unknown => {
    if (typeof value === "string") {
      if (parentKey === "error" && key === "timestamp") return "<error-timestamp>";
      if (parentKey === "error" && key === "requestId") return "<error-request-id>";
      if (ISO_DATE_TIME.test(value)) return "<timestamp>";
      return value;
    }
    if (Array.isArray(value)) return value.map((v) => walk(v, null, key, depth + 1));
    if (value !== null && typeof value === "object") {
      const obj = value as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (depth === 0 && k === "causal") out[k] = "<causal>";
        else if (k === "todayTasks" && v !== null && typeof v === "object") {
          const tile = { ...(v as Record<string, unknown>) };
          if (Array.isArray(tile.value)) {
            tile.value = tile.value.map((task) => {
              const t = { ...(task as Record<string, unknown>) };
              if (typeof t.id === "string") t.id = aliases.get(t.id.toLowerCase()) ?? t.id;
              return t;
            });
          }
          out[k] = walk(tile, k, key, depth + 1);
        } else {
          out[k] = walk(v, k, key, depth + 1);
        }
      }
      return out;
    }
    return value;
  };
  return walk(body, null, null, 0);
}

export interface LearnerHomeCaptureEntry {
  readonly status: number;
  readonly body: unknown;
  readonly sha256: string;
}

/** Captures normalized `GET /v1/internal/learner-home` per learner, returning both entries and `{ [userId]: sha256 }`. */
export async function captureLearnerHome(
  stack: NodeStack,
  learners: readonly string[],
): Promise<{ entries: Record<string, LearnerHomeCaptureEntry>; digests: Record<string, string> }> {
  const entries: Record<string, LearnerHomeCaptureEntry> = {};
  const digests: Record<string, string> = {};
  for (const userId of learners) {
    const aliases = await aliasesForUser(stack.plannerSql, userId);
    const res = await stack.readLearnerHome(userId);
    const body = normalizeLearnerHomeBody(res.body, aliases);
    assertOnlyLearnerUuid(body, userId, `learner-home(${userId})`);
    const digest = sha256(canonicalJson({ status: res.status, body } as unknown as Json));
    entries[userId] = { status: res.status, body, sha256: digest };
    digests[userId] = digest;
  }
  return { entries, digests };
}

function aliasId(value: unknown, aliases: Map<string, string>, where: string): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== "string") throw new Error(`W8-X capture: non-string id at ${where}`);
  const aliased = aliases.get(value.toLowerCase());
  if (!aliased) throw new Error(`W8-X capture: unknown id ${value} at ${where}`);
  return aliased;
}

function maskTs(value: unknown, clientSupplied: boolean, where: string): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== "string") throw new Error(`W8-X capture: non-string timestamp at ${where}`);
  return clientSupplied ? legacyPlannerInstant(value, where) : LEGACY_PLANNER_NORMALIZATION.timestamps.mask;
}

function sortBySortOrderAndId(tasks: JsonObject[]): JsonObject[] {
  return [...tasks].sort((a, b) => {
    const sa = Number(a.sortOrder ?? 0);
    const sb = Number(b.sortOrder ?? 0);
    if (sa !== sb) return sa - sb;
    return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
  });
}

function normalizeLegacyGet(route: string, raw: JsonObject, aliases: Map<string, string>, importOnlyLearner: boolean): JsonObject {
  const body = JSON.parse(JSON.stringify(raw)) as JsonObject;
  if (route === "GET /v1/planner/program") {
    for (const d of (body.days as JsonObject[] | undefined) ?? []) {
      d.id = aliasId(d.id, aliases, "program.days[].id") as Json;
      d.closedAt = maskTs(d.closedAt, importOnlyLearner, "program.days[].closedAt") as Json;
    }
    return body;
  }
  if (route === "GET /v1/planner/today") {
    const day = body.programDay as JsonObject | null;
    if (day) {
      day.id = aliasId(day.id, aliases, "today.programDay.id") as Json;
      day.closedAt = maskTs(day.closedAt, importOnlyLearner, "today.programDay.closedAt") as Json;
      day.tasks = sortBySortOrderAndId(
        ((day.tasks as JsonObject[] | undefined) ?? []).map((t) => ({
          ...t,
          id: aliasId(t.id, aliases, "today.tasks[].id") as Json,
          programDayId: aliasId(t.programDayId, aliases, "today.tasks[].programDayId") as Json,
          carriedFromTaskId: aliasId(t.carriedFromTaskId, aliases, "today.tasks[].carriedFromTaskId") as Json,
          completedAt: maskTs(t.completedAt, importOnlyLearner, "today.tasks[].completedAt") as Json,
          createdAt: maskTs(t.createdAt, false, "today.tasks[].createdAt") as Json,
        })),
      );
    }
    return body;
  }
  if (route === "GET /v1/planner/carry-blocked-tasks") {
    body.tasks = [...((body.tasks as JsonObject[] | undefined) ?? [])]
      .map((t) => ({ ...t, id: aliasId(t.id, aliases, "carry-blocked.tasks[].id") as Json }))
      .sort((a, b) => (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
    return body;
  }
  if (route === "GET /v1/planner/export") {
    for (const d of (body.days as JsonObject[] | undefined) ?? []) {
      d.id = aliasId(d.id, aliases, "export.days[].id") as Json;
      d.closedAt = maskTs(d.closedAt, importOnlyLearner, "export.days[].closedAt") as Json;
      d.tasks = sortBySortOrderAndId(
        ((d.tasks as JsonObject[] | undefined) ?? []).map((t) => ({
          ...t,
          id: aliasId(t.id, aliases, "export.tasks[].id") as Json,
          programDayId: aliasId(t.programDayId, aliases, "export.tasks[].programDayId") as Json,
          carriedFromTaskId: aliasId(t.carriedFromTaskId, aliases, "export.tasks[].carriedFromTaskId") as Json,
          completedAt: maskTs(t.completedAt, importOnlyLearner, "export.tasks[].completedAt") as Json,
          createdAt: maskTs(t.createdAt, false, "export.tasks[].createdAt") as Json,
        })),
      );
    }
    return body;
  }
  return body;
}

/** Captures normalized planner-api GET outputs per learner -> `{ [userId]: sha256 }`. */
export async function captureLegacyOutputs(
  stack: NodeStack,
  learners: readonly string[],
  asOf: string,
  importOnlyLearners: ReadonlySet<string>,
): Promise<Record<string, string>> {
  stack.clock.setToday(asOf);
  const digests: Record<string, string> = {};
  for (const userId of learners) {
    const aliases = await aliasesForUser(stack.plannerSql, userId);
    const importOnly = importOnlyLearners.has(userId);
    const routes: Array<[string, string]> = [
      ["GET /v1/planner/program", "/v1/planner/program"],
      ["GET /v1/planner/today", "/v1/planner/today"],
      ["GET /v1/planner/day-states", `/v1/planner/day-states?through=${asOf}`],
      ["GET /v1/planner/range-summary", `/v1/planner/range-summary?from=${RANGE_FROM}&to=${RANGE_TO}`],
      ["GET /v1/planner/carry-blocked-tasks", "/v1/planner/carry-blocked-tasks"],
      ["GET /v1/planner/export", "/v1/planner/export"],
    ];
    const normalized: Record<string, Json> = {};
    for (const [key, url] of routes) {
      const raw = await stack.asLearner<JsonObject>(userId, "GET", url);
      const body = normalizeLegacyGet(key, raw, aliases, importOnly);
      assertOnlyLearnerUuid(body, userId, `${key}(${userId})`);
      normalized[key] = body;
    }
    digests[userId] = sha256(canonicalJson(normalized));
  }
  return digests;
}
