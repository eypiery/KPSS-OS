import { sql } from "drizzle-orm";
import { check, jsonb, pgTable, smallint, boolean, unique, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { topics } from "./topics";

/**
 * P1-B (yeni) — `topics` global katalog olduğu için kullanıcıya özel konu
 * state'i (tamamlama + hakimiyet skoru) buraya taşındı. `ownerColumns()`
 * deseni (id/user_id/created_at/updated_at) mevcut user-owned tablolarla
 * (settings, tasks, ...) birebir aynı — `user_id` varsayılanı `auth.uid()`
 * (kullanıcı-bağlamlı yollarda), cron/backfill'de açıkça verilir.
 *
 * `unique(user_id, topic_id)` hem veri bütünlüğü kısıtı hem de "kullanıcı
 * bazlı topic progress listeleme" için gereken index'i sağlar (leftmost-
 * prefix ile `where user_id = ...` sorguları da bu index'i kullanır —
 * exam_subject_results/exam_topic_results'taki aynı desen, Bölüm 11.2).
 *
 * `trg_topic_create_sr` artık `topics` değil BU tablo üzerinde çalışır
 * (migration 0018) — `is_completed` false→true geçişi kullanıcının kendi
 * SR maddesini açar, global `topics` satırına hiç dokunmaz.
 */
export const userTopicProgress = pgTable(
  "user_topic_progress",
  {
    ...ownerColumns(),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    isCompleted: boolean("is_completed").notNull().default(false),
    masteryScore: smallint("mastery_score").notNull().default(0),
    masteryComponents: jsonb("mastery_components"),
  },
  (table) => [
    unique("user_topic_progress_user_id_topic_id_key").on(table.userId, table.topicId),
    check("user_topic_progress_mastery_score_check", sql`${table.masteryScore} between 0 and 100`),
  ],
);
