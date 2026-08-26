import { check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { authUsers } from "../profiles";
import { aiCoachThreads } from "./thread";

/**
 * AI-COACH-BACKEND-A — AI istek ve token kullanım günlüğü tablosu.
 * Güvenlik: Sır, token veya yetkilendirme başlığı ASLA depolanmaz.
 */
export const aiCoachUsage = pgTable(
  "ai_coach_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    threadId: uuid("thread_id").references(() => aiCoachThreads.id, { onDelete: "set null" }),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    latencyMs: integer("latency_ms").notNull(),
    status: text("status").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    totalTokens: integer("total_tokens"),
    errorMessage: text("error_message"),
  },
  (table) => [
    check(
      "ai_coach_usage_status_check",
      sql`${table.status} in ('success', 'provider_error', 'timeout', 'rate_limited', 'invalid_response')`,
    ),
    index("ai_coach_usage_user_requested_idx").on(table.userId, table.requestedAt),
    index("ai_coach_usage_requested_idx").on(table.requestedAt),
  ],
);
