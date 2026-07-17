import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { reviewOutcomeEnum } from "./enums";
import { semanticVersionCheck } from "./common";

/**
 * `review_record` — Review Workflow §24.1; Technical Architecture §2.9, §3.3.
 * Append-only: içerik+sürüm, reviewer, sonuç, ihlal kodları, kural
 * sürümleri, zaman damgası. "content+version" polimorfik olduğundan
 * `content_ref` FK değildir.
 */
export const reviewRecord = pgTable(
  "review_record",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    contentRef: text("content_ref").notNull(),
    contentVersion: text("content_version").notNull(),
    reviewerId: uuid("reviewer_id").notNull(),
    outcome: reviewOutcomeEnum("outcome").notNull(),
    violatedCodes: text("violated_codes").array().notNull(),
    ruleVersions: text("rule_versions").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [semanticVersionCheck("review_record_content_version_format_check", table.contentVersion)],
);
