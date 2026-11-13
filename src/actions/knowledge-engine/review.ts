"use server";

import type { ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type {
  EntryGateResult,
  ExitGateResult,
  InvalidReviewSubmission,
} from "@/services/knowledge-engine/review.service";
import { withKeActor } from "@/application/ke-authoring-facts";
import { requireAuthenticatedUser, requireKeRole, resolveKeActorIfAssigned, withKeActorIfAssigned } from "./auth";
import {
  assertReviewEntryCore,
  assertReviewExitCore,
  openSourceDefectEscalationCore,
  submitReviewOutcomeCore,
} from "./review.core";
import {
  submitReviewOutcomeActionSchema,
  openSourceDefectEscalationActionSchema,
  type AssertReviewEntryActionInput,
  type AssertReviewExitActionInput,
  type OpenSourceDefectEscalationActionInput,
  type SubmitReviewOutcomeActionInput,
} from "./review.schema";

/**
 * `review.*` — Architecture §7: "submit outcome (approve/rework/reject),
 * open source-defect escalation". Authority gate: "independent Reviewer
 * (Review §6.1)" — dört-göz (yazar ≠ reviewer) denetimi ARTIK GERÇEKTEN
 * uygulanır (P2-D, migration 0035 `block_version.created_by`) — bkz.
 * `DrizzleReviewService.submitOutcome` kod notu. `assertEntry`/`assertExit`
 * çoğu kriter için hâlâ fail-closed'dır (Validation Engine/AI/DoD alt
 * sistemleri henüz kablolı değil — bkz. Sprint 7 teslim raporu).
 *
 * P2-A (AUTHZ-02 / C-16 kapanışı) — `submitReviewOutcome`/
 * `openSourceDefectEscalation` artık `requireKeRole()` ile korunur;
 * `reviewerId`/`actingAs` client'tan ASLA alınmaz, sunucu-türetilmiş
 * `{userId, role}` ile doldurulur (bkz. `governance.ts` aynı desen).
 * `assertReviewEntry`/`assertReviewExit` salt-okunur gate kontrolleridir,
 * kimlik alanı taşımaz — yalnızca oturum yeterlidir (Section 8: "do not
 * over-restrict normal read operations").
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
  const user = await requireAuthenticatedUser();
  // W5-D1b — `review.assert_exit` writes `validation_result` rows (an authoring fact) but has no KE-role gate:
  // bind the caller's KE actor when they hold one (read-only lookup, authorization unchanged).
  const actor = await resolveKeActorIfAssigned(user.id);
  return withKeActorIfAssigned(actor, () => assertReviewExitCore(input));
}

export async function submitReviewOutcome(
  input: SubmitReviewOutcomeActionInput,
): Promise<Result<ReviewRecord, InvalidReviewSubmission>> {
  const parsed = submitReviewOutcomeActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => submitReviewOutcomeCore({ ...parsed, reviewerId: actor.userId, actingAs: actor.role }));
}

export async function openSourceDefectEscalation(input: OpenSourceDefectEscalationActionInput): Promise<void> {
  const parsed = openSourceDefectEscalationActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => openSourceDefectEscalationCore({ ...parsed, actingAs: actor.role }));
}
