import { sql } from "drizzle-orm";
import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { authUsers } from "./profiles";
import { topics } from "./topics";

/**
 * Workbook Kartı (E-1) — Data Model FINAL §5.
 * P1-G Exit Gate #1 — ROOT user-owned tablo: `user_id` doğrudan
 * `auth.users(id)` ON DELETE CASCADE.
 */
export const workbookCards = pgTable(
  "workbook_cards",
  {
    ...ownerColumns(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id),
    questionFace: text("question_face").notNull(),
    answerFace: text("answer_face").notNull(),
  },
  (table) => [index("workbook_cards_user_topic_idx").on(table.userId, table.topicId)],
);
