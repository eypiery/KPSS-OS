import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "../profiles";
import { aiCoachThreads } from "./thread";

/**
 * AI-COACH-BACKEND-A — Konuşma mesajları tablosu.
 * Rol: 'user' veya 'assistant'.
 * Güvenlik: Kullanıcı yalnızca 'user' rolü ekleyebilir; 'assistant' sunucu tarafından yazılır.
 */
export const aiCoachMessages = pgTable(
  "ai_coach_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => aiCoachThreads.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("ai_coach_messages_role_check", sql`${table.role} in ('user', 'assistant')`),
    check("ai_coach_messages_content_length_check", sql`char_length(${table.content}) between 1 and 5000`),
    index("ai_coach_messages_thread_created_idx").on(table.threadId, table.createdAt, table.id),
    index("ai_coach_messages_user_idx").on(table.userId),
  ],
);
