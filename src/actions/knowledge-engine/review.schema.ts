import { z } from "zod";
import { REVIEW_OUTCOME_VALUES } from "@/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "@/domain/knowledge-engine/shared/roles";

/** `review.*` Server Action girdi şemaları — Architecture §7 tablosu / §10. */
export const assertReviewEntrySchema = z.object({ contentRef: z.string().min(1, "contentRef zorunlu.") });
export type AssertReviewEntryActionInput = z.infer<typeof assertReviewEntrySchema>;

export const assertReviewExitSchema = z.object({ contentRef: z.string().min(1, "contentRef zorunlu.") });
export type AssertReviewExitActionInput = z.infer<typeof assertReviewExitSchema>;

export const submitReviewOutcomeSchema = z.object({
  contentRef: z.string().min(1, "contentRef zorunlu."),
  contentVersion: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
  reviewerId: z.string().uuid("Geçersiz reviewerId."),
  outcome: z.enum(REVIEW_OUTCOME_VALUES),
  violatedCodes: z.array(z.string()).default([]),
  ruleVersions: z.string().min(1, "ruleVersions zorunlu (registry sürüm damgası)."),
  actingAs: z.enum(ROLE_VALUES),
});
export type SubmitReviewOutcomeActionInput = z.infer<typeof submitReviewOutcomeSchema>;

export const openSourceDefectEscalationSchema = z.object({
  contentRef: z.string().min(1, "contentRef zorunlu."),
  reason: z.string().trim().min(1, "reason zorunlu."),
  escalatedTo: z.enum(["unit_owner", "domain_owner"]),
  actingAs: z.enum(ROLE_VALUES),
});
export type OpenSourceDefectEscalationActionInput = z.infer<typeof openSourceDefectEscalationSchema>;
