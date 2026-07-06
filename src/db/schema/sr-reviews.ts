import { pgTable, smallint, timestamp, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { reviewResultEnum } from "./enums";
import { srItems } from "./sr-items";

/** 10.9 `sr_reviews` — Tekrar Geçmişi. */
export const srReviews = pgTable("sr_reviews", {
  ...ownerColumns(),
  srItemId: uuid("sr_item_id")
    .notNull()
    .references(() => srItems.id, { onDelete: "cascade" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }).notNull().defaultNow(),
  result: reviewResultEnum("result").notNull(),
  stepBefore: smallint("step_before").notNull(),
  stepAfter: smallint("step_after").notNull(),
});
