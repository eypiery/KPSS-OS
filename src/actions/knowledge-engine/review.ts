"use server";

import type { ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type {
  EntryGateResult,
  ExitGateResult,
  InvalidReviewSubmission,
} from "@/services/knowledge-engine/review.service";
import { requireAuthenticatedUser } from "./auth";
import {
  assertReviewEntryCore,
  assertReviewExitCore,
  openSourceDefectEscalationCore,
  submitReviewOutcomeCore,
} from "./review.core";
import type {
  AssertReviewEntryActionInput,
  AssertReviewExitActionInput,
  OpenSourceDefectEscalationActionInput,
  SubmitReviewOutcomeActionInput,
} from "./review.schema";

/**
 * `review.*` — Architecture §7: "submit outcome (approve/rework/reject),
 * open source-defect escalation". Authority gate: "independent Reviewer
 * (Review §6.1)" — dört-göz (yazar ≠ reviewer) denetimi Sprint 3'te
 * IMPLEMENTATION BLOCKED'dır (hiçbir tablo "yazar" saklamaz — bkz.
 * `DrizzleReviewService` kod notu); B-1 rol doğrulamasını da engeller.
 * `assertEntry`/`assertExit` çoğu kriter için Sprint 3'te fail-closed'dır
 * (Validation Engine/AI/DoD alt sistemleri henüz kablolı değil — bkz.
 * Sprint 7 teslim raporu).
 *
 * Çekirdek mantık `review.core.ts`tedir (`"use server"` DEĞİL) — Full Red
 * Team Finding 10 (bkz. `blocks.core.ts` doc-comment, ayrıntılı gerekçe
 * orada).
 */

export async function assertReviewEntry(input: AssertReviewEntryActionInput): Promise<EntryGateResult> {
  await requireAuthenticatedUser();
  return assertReviewEntryCore(input);
}

export async function assertReviewExit(input: AssertReviewExitActionInput): Promise<ExitGateResult> {
  await requireAuthenticatedUser();
  return assertReviewExitCore(input);
}

export async function submitReviewOutcome(
  input: SubmitReviewOutcomeActionInput,
): Promise<Result<ReviewRecord, InvalidReviewSubmission>> {
  await requireAuthenticatedUser();
  return submitReviewOutcomeCore(input);
}

export async function openSourceDefectEscalation(input: OpenSourceDefectEscalationActionInput): Promise<void> {
  await requireAuthenticatedUser();
  return openSourceDefectEscalationCore(input);
}
