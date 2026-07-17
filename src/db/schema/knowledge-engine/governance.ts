import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { rfcStageEnum } from "./enums";
import { validationRule } from "./validation";

/** `rfc` — Governance §11, §24; Technical Architecture §2.9, §3.3, §11.2 (yedi aşama). */
export const rfc = pgTable("rfc", {
  id: uuid("id").primaryKey().defaultRandom(),
  stage: rfcStageEnum("stage").notNull(),
  proposedBy: uuid("proposed_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** `adr` — Governance §11, §24. */
export const adr = pgTable("adr", {
  id: uuid("id").primaryKey().defaultRandom(),
  rfcId: uuid("rfc_id")
    .notNull()
    .references(() => rfc.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * `exception_record` — Governance §14.1; Content Spec §18.4.
 * `rule`, `validation_rule.val_id`e referans verir (Validation §12.2.1:
 * non-overridable küme için asla oluşturulmaz — bu, servis katmanında
 * denetlenir, burada yalnızca varolan bir kurala işaret etmesi
 * zorunludur). `review_date` NOT NULL — açık uçlu istisna YASAKTIR (§14.1.1).
 */
export const exceptionRecord = pgTable("exception_record", {
  id: uuid("id").primaryKey().defaultRandom(),
  rule: text("rule")
    .notNull()
    .references(() => validationRule.valId, { onDelete: "restrict" }),
  scope: text("scope").notNull(),
  reason: text("reason").notNull(),
  approverId: uuid("approver_id").notNull(),
  reviewDate: timestamp("review_date", { withTimezone: true }).notNull(),
});

/** `override_record` — Validation §12.3. */
export const overrideRecord = pgTable("override_record", {
  id: uuid("id").primaryKey().defaultRandom(),
  rule: text("rule")
    .notNull()
    .references(() => validationRule.valId, { onDelete: "restrict" }),
  scope: text("scope").notNull(),
  reason: text("reason").notNull(),
  approverId: uuid("approver_id").notNull(),
  reviewDate: timestamp("review_date", { withTimezone: true }).notNull(),
});

/** `audit_log` — Governance §20; Validation §7.0.1. Append-only, değişmez `VAL-####`e referans verir. */
export const auditLog = pgTable("audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  ruleRef: text("rule_ref")
    .notNull()
    .references(() => validationRule.valId, { onDelete: "restrict" }),
  actorId: uuid("actor_id").notNull(),
  action: text("action").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
