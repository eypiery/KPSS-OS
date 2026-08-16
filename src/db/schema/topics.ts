import { pgTable, smallint, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { subjects } from "./subjects";

/**
 * 10.3 `topics` — Konular. P1-B: GLOBAL KATALOG — `user_id`, `is_completed`,
 * `mastery_score`, `mastery_components` KALDIRILDI; bunlar artık kullanıcıya
 * özel state olarak `user_topic_progress`'te yaşıyor (bkz. o dosya).
 * `unique(subject_id, name)` DEĞİŞMEDİ — bu kısıt zaten `user_id`'den
 * bağımsızdı (Phase1_Multiuser_Migration_Plan.md F2), global tabloda da
 * doğru anlamı taşıyor: aynı ders içinde aynı isimde iki konu olamaz.
 */
export const topics = pgTable(
  "topics",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: smallint("sort_order").notNull(),
  },
  (table) => [unique("topics_subject_id_name_key").on(table.subjectId, table.name)],
);
