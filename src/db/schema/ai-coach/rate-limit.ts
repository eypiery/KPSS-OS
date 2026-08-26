import { check, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { authUsers } from "../profiles";

/**
 * AI-COACH-BACKEND-A — PostgreSQL tabanlı AI istek hız sınırlama tablosu.
 * Kullanıcı başına dakikalık ve saatlik pencere takibi yapar.
 */
export const aiCoachRateLimits = pgTable(
  "ai_coach_rate_limits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    windowType: text("window_type").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    requestCount: integer("request_count").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("ai_coach_rate_limits_window_type_check", sql`${table.windowType} in ('minute', 'hour')`),
    unique("ai_coach_rate_limits_user_window_key").on(table.userId, table.windowType, table.windowStart),
    index("ai_coach_rate_limits_user_idx").on(table.userId, table.windowType, table.windowStart),
  ],
);
