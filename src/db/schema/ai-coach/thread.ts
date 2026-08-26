import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "../profiles";

/**
 * AI-COACH-BACKEND-A — Konuşma dizisi (thread) tablosu.
 * Her kullanıcı kendi AI koç konuşmalarına sahiptir.
 */
export const aiCoachThreads = pgTable(
  "ai_coach_threads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Yeni konuşma"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("ai_coach_threads_title_length_check", sql`char_length(${table.title}) between 1 and 100`),
    index("ai_coach_threads_user_updated_idx").on(table.userId, table.updatedAt, table.id),
  ],
);
