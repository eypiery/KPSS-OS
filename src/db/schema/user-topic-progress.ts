import { sql } from "drizzle-orm";
import { check, jsonb, pgTable, smallint, boolean, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { authUsers } from "./profiles";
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
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    isCompleted: boolean("is_completed").notNull().default(false),
    masteryScore: smallint("mastery_score").notNull().default(0),
    masteryComponents: jsonb("mastery_components"),
    // P1-G (R9) — yalnızca cron'un stepMastery upsert'i tarafından set edilir;
    // `updated_at` (setTopicCompletedCore gibi mastery-ilgisiz yazımlarca da
    // bump edilebiliyor) dirty-detection watermark'ı olarak GÜVENİLİR DEĞİL —
    // bu izole kolon o karışmayı yapısal olarak imkânsız kılar. NULL = "hiç
    // hesaplanmadı" (yeni satır veya trg_ss_invalidate_mastery ile geçersiz
    // kılınmış) — dirty-set sorgusunun kendisi bu semantiği kullanır.
    masteryCalculatedAt: timestamp("mastery_calculated_at", { withTimezone: true }),
  },
  (table) => [
    unique("user_topic_progress_user_id_topic_id_key").on(table.userId, table.topicId),
    check("user_topic_progress_mastery_score_check", sql`${table.masteryScore} between 0 and 100`),
  ],
);
