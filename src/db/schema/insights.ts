import { sql } from "drizzle-orm";
import { check, index, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { insightSeverityEnum, insightStatusEnum } from "./enums";
import { authUsers } from "./profiles";
import { subjects } from "./subjects";
import { INSIGHT_TYPES } from "./taxonomies";
import { topics } from "./topics";

const insightTypeList = INSIGHT_TYPES.map((t) => `'${t}'`).join(", ");

/** 10.13 `insights` — İçgörüler (R1–R8 kural motorunun çıktısı; kurallar S4'te dolar). */
export const insights = pgTable(
  "insights",
  {
    ...ownerColumns(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    severity: insightSeverityEnum("severity").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    subjectId: uuid("subject_id").references(() => subjects.id),
    topicId: uuid("topic_id").references(() => topics.id),
    status: insightStatusEnum("status").notNull().default("aktif"),
    ruleKey: text("rule_key").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
  },
  (table) => [
    unique("insights_user_id_dedupe_key_key").on(table.userId, table.dedupeKey),
    check("insights_type_check", sql.raw(`type in (${insightTypeList})`)),
    // Aktif içgörü şeridi (Bölüm 11.2).
    index("insights_user_status_created_idx").on(
      table.userId,
      table.status,
      table.createdAt.desc(),
    ),
  ],
);
