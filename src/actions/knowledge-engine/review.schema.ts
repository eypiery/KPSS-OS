import { z } from "zod";
import { REVIEW_OUTCOME_VALUES } from "@/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "@/domain/knowledge-engine/shared/roles";

/**
 * P2-A (AUTHZ-02) — `governance.schema.ts`teki aynı iki-katman deseni:
 * `*CoreSchema` (`review.core.ts`nin iç sözleşmesi, kimlik alanlarını
 * içerir) vs `*ActionSchema` (gerçek client-facing girdi, kimlik/yetki
 * alanı yok — `review.ts` bunları `requireKeRole()`den doldurur).
 */

// ============================================================
// CORE
// ============================================================

/** Kimlik alanı yok — core ve action katmanı için tek, ortak şema yeterli. */
export const assertReviewEntrySchema = z.object({ contentRef: z.string().min(1, "contentRef zorunlu.") });
export type AssertReviewEntryActionInput = z.infer<typeof assertReviewEntrySchema>;

export const assertReviewExitSchema = z.object({ contentRef: z.string().min(1, "contentRef zorunlu.") });
export type AssertReviewExitActionInput = z.infer<typeof assertReviewExitSchema>;

export const submitReviewOutcomeCoreSchema = z.object({
  contentRef: z.string().min(1, "contentRef zorunlu."),
  contentVersion: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
  reviewerId: z.string().uuid("Geçersiz reviewerId."),
  outcome: z.enum(REVIEW_OUTCOME_VALUES),
  violatedCodes: z.array(z.string()).default([]),
  ruleVersions: z.string().min(1, "ruleVersions zorunlu (registry sürüm damgası)."),
  actingAs: z.enum(ROLE_VALUES),
});
export type SubmitReviewOutcomeCoreInput = z.infer<typeof submitReviewOutcomeCoreSchema>;

export const openSourceDefectEscalationCoreSchema = z.object({
  contentRef: z.string().min(1, "contentRef zorunlu."),
  reason: z.string().trim().min(1, "reason zorunlu."),
  escalatedTo: z.enum(["unit_owner", "domain_owner"]),
  actingAs: z.enum(ROLE_VALUES),
});
export type OpenSourceDefectEscalationCoreInput = z.infer<typeof openSourceDefectEscalationCoreSchema>;

// ============================================================
// ACTION — client-facing (kimlik/yetki alanı yok)
// ============================================================

export const submitReviewOutcomeActionSchema = z.object({
  contentRef: z.string().min(1, "contentRef zorunlu."),
  contentVersion: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
  outcome: z.enum(REVIEW_OUTCOME_VALUES),
  violatedCodes: z.array(z.string()).default([]),
  ruleVersions: z.string().min(1, "ruleVersions zorunlu (registry sürüm damgası)."),
});
export type SubmitReviewOutcomeActionInput = z.infer<typeof submitReviewOutcomeActionSchema>;

/** `escalatedTo` bir ROUTING hedefidir (kime eskalasyon açılacağı), çağıranın kimliği DEĞİL — client input olarak kalır. */
export const openSourceDefectEscalationActionSchema = z.object({
  contentRef: z.string().min(1, "contentRef zorunlu."),
  reason: z.string().trim().min(1, "reason zorunlu."),
  escalatedTo: z.enum(["unit_owner", "domain_owner"]),
});
export type OpenSourceDefectEscalationActionInput = z.infer<typeof openSourceDefectEscalationActionSchema>;
