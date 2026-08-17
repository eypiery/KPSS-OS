import { foreignKey, pgTable, smallint, timestamp, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { reviewResultEnum } from "./enums";
import { srItems } from "./sr-items";

/**
 * 10.9 `sr_reviews` — Tekrar Geçmişi.
 *
 * P1-G Exit Gate #1 — doğrudan `auth.users` FK YOK: bu tablo `sr_items`'ın
 * composite ownership FK'si (`ON DELETE CASCADE`, korunur) üzerinden miras
 * yoluyla temizlenir (Referential Integrity Hardening — Recommended
 * Architecture, "3 CASCADE-inheriting child").
 */
export const srReviews = pgTable(
  "sr_reviews",
  {
    ...ownerColumns(),
    srItemId: uuid("sr_item_id").notNull(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }).notNull().defaultNow(),
    result: reviewResultEnum("result").notNull(),
    stepBefore: smallint("step_before").notNull(),
    stepAfter: smallint("step_after").notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.srItemId, table.userId],
      foreignColumns: [srItems.id, srItems.userId],
      name: "sr_reviews_sr_item_id_user_id_fk",
    }).onDelete("cascade"),
  ],
);
