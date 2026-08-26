import { sql } from "drizzle-orm";
import { bigint, check, index, jsonb, pgTable, smallint, boolean, timestamp, unique, uuid } from "drizzle-orm/pg-core";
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
    // P1-G Exit Gate #2 (concurrency hardening) — bu kolonun rolü ARTIK
    // yalnızca metadata/observability'dir ("bu başarılı hesaplama hangi DB
    // anında üretildi"), correctness/dirty-detection watermark'ı DEĞİLDİR
    // (bkz. `mastery_input_version`'ın dosya-üstü notu — timestamp
    // karşılaştırması iki farklı transaction'ın saatini karşılaştırmak
    // zorunda kaldığından tek başına kanıtlanamaz bir garantiydi). NULL =
    // "dirty" (hiç hesaplanmadı veya bir input mutation'ı geçersiz kıldı) —
    // dirty-set sorgusu artık YALNIZCA bu NULL/NOT-NULL durumuna bakar.
    masteryCalculatedAt: timestamp("mastery_calculated_at", { withTimezone: true }),
    // P1-G Exit Gate #2 — mastery hesaplamasını etkileyen INPUT state'in kaç
    // kez değiştiğinin monoton sayacı (compute-generation DEĞİL). Yalnızca
    // input-invalidation trigger'ları (study_sessions/sr_items INSERT/UPDATE/
    // DELETE, `invalidate_topic_mastery()`) artırır; mastery writer'ın
    // KENDİSİ ASLA artırmaz. Optimistic-concurrency (CAS) versiyonu: mastery
    // writer `WHERE mastery_input_version = <okunan değer>` ile yazar — arada
    // bir invalidation olduysa (NULL→NULL dahil, çünkü versiyon her zaman
    // artar) stale yazım 0-satır olur. Value-based CAS'in (yalnız
    // `mastery_calculated_at`'a dayanan) NULL→NULL ayırt edememe açığını
    // kapatır — bkz. final rapor "NULL-to-NULL CAS Gap".
    masteryInputVersion: bigint("mastery_input_version", { mode: "number" }).notNull().default(0),
  },
  (table) => [
    unique("user_topic_progress_user_id_topic_id_key").on(table.userId, table.topicId),
    // SOCIAL-S2 (migration 0039) — `social_posts.topic_progress_id`in composite
    // ownership FK hedefi.
    unique("user_topic_progress_id_user_id_key").on(table.id, table.userId),
    check("user_topic_progress_mastery_score_check", sql`${table.masteryScore} between 0 and 100`),
    // P1-G Exit Gate #3 (Refresh Fan-Out Scaling) — nightly scheduler'ın
    // GLOBAL "hangi kullanıcılar dirty" keşfi için (`SELECT DISTINCT user_id
    // ... WHERE mastery_calculated_at IS NULL`, user_id eşitliği YOK) —
    // mevcut `(user_id, topic_id)` unique index'i bu şekle uymaz (yalnızca
    // correlated per-user sorgular için yeterliydi).
    index("user_topic_progress_dirty_idx")
      .on(table.userId)
      .where(sql`${table.masteryCalculatedAt} is null`),
  ],
);
