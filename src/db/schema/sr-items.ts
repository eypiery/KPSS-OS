import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, pgTable, smallint, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { srRefTypeEnum, srStatusEnum } from "./enums";
import { authUsers } from "./profiles";
import { topics } from "./topics";
import { wrongAnswers } from "./wrong-answers";

/**
 * 10.8 `sr_items` — Aralıklı Tekrar Maddeleri. Sabit merdiven: 1/3/7/14/30.
 *
 * P1-G Exit Gate #1 — `user_id` doğrudan `auth.users(id)` ON DELETE CASCADE
 * (ROOT — `wrong_answer_id` nullable olduğundan `wrong_answers`'a
 * güvenilemez). `unique(id, user_id)` — `sr_reviews`'ın composite ownership
 * FK'sinin hedefi. `wrong_answer_id` artık composite ownership FK
 * (`(wrong_answer_id, user_id) → wrong_answers(id, user_id)`) — kendi
 * tek-kolonlu `.unique()` kardinalite kısıtı (1:1) AYRI, korunur.
 */
export const srItems = pgTable(
  "sr_items",
  {
    ...ownerColumns(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    refType: srRefTypeEnum("ref_type").notNull(),
    topicId: uuid("topic_id").references(() => topics.id),
    wrongAnswerId: uuid("wrong_answer_id").unique(),
    currentStep: smallint("current_step").notNull().default(1),
    nextReviewDate: date("next_review_date").notNull(),
    status: srStatusEnum("status").notNull().default("aktif"),
    lapseCount: smallint("lapse_count").notNull().default(0),
  },
  (table) => [
    unique("sr_items_id_user_id_key").on(table.id, table.userId),
    foreignKey({
      columns: [table.wrongAnswerId, table.userId],
      foreignColumns: [wrongAnswers.id, wrongAnswers.userId],
      name: "sr_items_wrong_answer_id_user_id_fk",
    }),
    check("sr_items_current_step_check", sql`${table.currentStep} in (1, 3, 7, 14, 30)`),
    // Referans bütünlüğü — XOR: konu XOR yanlış (Bölüm 10.8, Kısıt 1).
    check(
      "sr_items_ref_xor_check",
      sql`(${table.refType} = 'konu' AND ${table.topicId} is not null AND ${table.wrongAnswerId} is null)
          OR (${table.refType} = 'yanlis' AND ${table.wrongAnswerId} is not null AND ${table.topicId} is null)`,
    ),
    // Aktif konu maddesi tekilliği (RT2-09, Bölüm 10.8 Kısıt 2).
    uniqueIndex("sr_items_active_topic_uniqueness")
      .on(table.userId, table.topicId)
      .where(sql`${table.refType} = 'konu' AND ${table.status} = 'aktif'`),
    // Günlük tekrar kuyruğu — en sıcak sorgu (Bölüm 11.2).
    index("sr_items_user_next_review_idx")
      .on(table.userId, table.nextReviewDate)
      .where(sql`${table.status} = 'aktif'`),
    // P1-G Exit Gate #3 (Refresh Fan-Out Scaling) — nightly scheduler'ın
    // GLOBAL "hangi kullanıcılar SR-due" keşfi için (`SELECT DISTINCT
    // user_id ... WHERE status='aktif' AND next_review_date < app_today()`,
    // user_id eşitliği YOK). Yukarıdaki `sr_items_user_next_review_idx`
    // (user_id leading) bu şekle uymaz — next_review_date LEADING olması,
    // yalnızca gerçekten vadesi geçmiş satırları ziyaret eden bir range scan
    // sağlar (B-tree leading-column semantics). Mevcut correlated per-user
    // sorgular (stepSrDebtBuffer/R4) yukarıdaki index'i kullanmaya devam
    // eder — İKİSİ de gerekli, birbirinin yerine geçmez.
    index("sr_items_due_date_idx")
      .on(table.nextReviewDate, table.userId)
      .where(sql`${table.status} = 'aktif'`),
  ],
);
