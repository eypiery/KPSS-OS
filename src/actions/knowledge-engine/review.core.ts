import type { ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import { UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type {
  EntryGateResult,
  ExitGateResult,
  InvalidReviewSubmission,
} from "@/services/knowledge-engine/review.service";
import { keServices } from "./wiring";
import {
  assertReviewEntrySchema,
  assertReviewExitSchema,
  openSourceDefectEscalationCoreSchema,
  submitReviewOutcomeCoreSchema,
  type AssertReviewEntryActionInput,
  type AssertReviewExitActionInput,
  type OpenSourceDefectEscalationCoreInput,
  type SubmitReviewOutcomeCoreInput,
} from "./review.schema";

/**
 * `review.*` çekirdek mantığı — auth çözümlemesinden AYRI bir dosyada
 * (`"use server"` YOK). Full Red Team Finding 10 (bkz. `blocks.core.ts`
 * doc-comment, ayrıntılı gerekçe orada): bu ayrım, `*Core` fonksiyonlarının
 * kendi başına çağrılabilir bir Server Action RPC uç noktası haline
 * gelmesini önler.
 */

export async function assertReviewEntryCore(input: AssertReviewEntryActionInput): Promise<EntryGateResult> {
  const parsed = assertReviewEntrySchema.parse(input);
  return keServices.reviewService.assertEntry(parsed.contentRef);
}

export async function assertReviewExitCore(input: AssertReviewExitActionInput): Promise<ExitGateResult> {
  const parsed = assertReviewExitSchema.parse(input);
  return keServices.reviewService.assertExit(parsed.contentRef);
}

export async function submitReviewOutcomeCore(
  input: SubmitReviewOutcomeCoreInput,
): Promise<Result<ReviewRecord, InvalidReviewSubmission>> {
  const parsed = submitReviewOutcomeCoreSchema.parse(input);
  return keServices.reviewService.submitOutcome(
    {
      contentRef: parsed.contentRef,
      contentVersion: parsed.contentVersion,
      reviewerId: UserId(parsed.reviewerId),
      outcome: parsed.outcome,
      violatedCodes: parsed.violatedCodes,
      ruleVersions: parsed.ruleVersions,
    },
    parsed.actingAs,
  );
}

export async function openSourceDefectEscalationCore(input: OpenSourceDefectEscalationCoreInput): Promise<void> {
  const parsed = openSourceDefectEscalationCoreSchema.parse(input);
  return keServices.reviewService.openSourceDefectEscalation(
    { contentRef: parsed.contentRef, reason: parsed.reason, escalatedTo: parsed.escalatedTo },
    parsed.actingAs,
  );
}
