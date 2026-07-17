import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { topics } from "./topics";

/** Workbook Kartı (E-1) — Data Model FINAL §5. */
export const workbookCards = pgTable(
  "workbook_cards",
  {
    ...ownerColumns(),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id),
    questionFace: text("question_face").notNull(),
    answerFace: text("answer_face").notNull(),
  },
  (table) => [index("workbook_cards_user_topic_idx").on(table.userId, table.topicId)],
);
