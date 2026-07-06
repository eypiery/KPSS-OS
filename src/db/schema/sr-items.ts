import { sql } from "drizzle-orm";
import { check, date, index, pgTable, smallint, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { srRefTypeEnum, srStatusEnum } from "./enums";
import { topics } from "./topics";
import { wrongAnswers } from "./wrong-answers";

/** 10.8 `sr_items` — Aralıklı Tekrar Maddeleri. Sabit merdiven: 1/3/7/14/30. */
export const srItems = pgTable(
  "sr_items",
  {
    ...ownerColumns(),
    refType: srRefTypeEnum("ref_type").notNull(),
    topicId: uuid("topic_id").references(() => topics.id),
    wrongAnswerId: uuid("wrong_answer_id")
      .references(() => wrongAnswers.id)
      .unique(),
    currentStep: smallint("current_step").notNull().default(1),
    nextReviewDate: date("next_review_date").notNull(),
    status: srStatusEnum("status").notNull().default("aktif"),
    lapseCount: smallint("lapse_count").notNull().default(0),
  },
  (table) => [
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
  ],
);
