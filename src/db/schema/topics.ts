import { sql } from "drizzle-orm";
import { boolean, check, jsonb, pgTable, smallint, text, unique, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { subjects } from "./subjects";

/** 10.3 `topics` — Konular. */
export const topics = pgTable(
  "topics",
  {
    ...ownerColumns(),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: smallint("sort_order").notNull(),
    isCompleted: boolean("is_completed").notNull().default(false),
    masteryScore: smallint("mastery_score").notNull().default(0),
    masteryComponents: jsonb("mastery_components"),
  },
  (table) => [
    unique("topics_subject_id_name_key").on(table.subjectId, table.name),
    check("topics_mastery_score_check", sql`${table.masteryScore} between 0 and 100`),
  ],
);
