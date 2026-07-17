import type { ValidationInput, ValidationRuleFn } from "../types";
import { asSnapshot } from "../snapshot";
import { meetsDensityRatio } from "../../density";
import { exceedsNewConceptLimit, exceedsStepLimit, firstParagraphOrSentenceViolation } from "../../cognitive-load";
import { isBannedActionVerb } from "../../bloom-verb";

/**
 * Content Spec §15.4 P-ailesi (Validation Rules §4.7 L6).
 *
 * Sprint 5 (SSoT/DRY): P-ailesinin pedagojik determinantları artık kanonik
 * saf domain modüllerinden okunur — P-02 → `density.ts` (§11.2), P-03/P-04/
 * P-05 → `cognitive-load.ts` (§11.3), P-06 → `bloom-verb.ts` (§5.3). Bu,
 * Architecture §15'in listelediği modülleri tek gerçek kaynak yapar; eşik/
 * liste değerleri burada TEKRARLANMAZ. (Sprint 4'teki interim satır-içi
 * kopyalar kaldırıldı; davranış deltaları Sprint 5 teslim raporu §3'te.)
 */

function outcome(valId: string, passed: boolean, locus: string) {
  return { valId, passed, locus };
}

/** P-01: En az 1 Learning Objective bağlı. */
export const pRule01: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return outcome("P-01", true, input.entityRef);
  return outcome("P-01", snapshot.learningObjectiveIds.length > 0, input.entityRef);
};

/**
 * P-02: Bilgi yoğunluğu ≥%80 (Governance-pending, interim Mandatory —
 * §6.4b). Ölçüm `density.ts` (§11.2, kanonik SSoT) `meetsDensityRatio`ine
 * devredilir: değer-katan oran = dolgu-imzası taşımayan cümle oranı ≥ %80
 * (§11.2(3) meta öğrenme-vaadi cümleleri de dolgu sayılır).
 */
export const pRule02: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block" || !snapshot.bodyText) return outcome("P-02", true, input.entityRef);
  return outcome("P-02", meetsDensityRatio(snapshot.bodyText), `${input.entityRef}#density`);
};

/** P-03: Tek Block en fazla 1 yeni Concept (§11.3 `cognitive-load.ts`). Yapısal proxy — "yenilik" global bağlam gerektirir; bağlı toplam concept sayısı 1'i aşarsa işaretlenir. */
export const pRule03: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return outcome("P-03", true, input.entityRef);
  return outcome("P-03", !exceedsNewConceptLimit(snapshot.conceptIds.length), `${input.entityRef}#concepts`);
};

/** P-04: Paragraf ≤5 cümle, cümle ≤35 kelime (§11.3 `cognitive-load.ts`). Verbatim istisnası: Editorial §3.5 — escape-işaretli bölümler çağıran tarafça `bodyText`e dahil edilmeyebilir. */
export const pRule04: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block" || !snapshot.bodyText) return outcome("P-04", true, input.entityRef);
  const violation = firstParagraphOrSentenceViolation(snapshot.bodyText);
  if (violation === null) return outcome("P-04", true, input.entityRef);
  return outcome("P-04", false, `${input.entityRef}#${violation}`);
};

/** P-05: `procedure`/`worked_example` ≤7 adım (§11.3 `cognitive-load.ts`). */
export const pRule05: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return outcome("P-05", true, input.entityRef);
  if (snapshot.block.type !== "procedure" && snapshot.block.type !== "worked_example") {
    return outcome("P-05", true, input.entityRef);
  }
  if (snapshot.stepCount === null) return outcome("P-05", true, input.entityRef);
  return outcome("P-05", !exceedsStepLimit(snapshot.stepCount), `${input.entityRef}#steps`);
};

/** P-06: Yasak (ölçülemez) fiil içeren LO reddedilir (§5.3/§5.2 `bloom-verb.ts`). */
export const pRule06: ValidationRuleFn = (input: ValidationInput) => {
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "learning_objective") return outcome("P-06", true, input.entityRef);
  return outcome("P-06", !isBannedActionVerb(snapshot.learningObjective.actionVerb), `${input.entityRef}#actionVerb`);
};

export const P_RULES: ReadonlyMap<string, ValidationRuleFn> = new Map([
  ["P-01", pRule01],
  ["P-02", pRule02],
  ["P-03", pRule03],
  ["P-04", pRule04],
  ["P-05", pRule05],
  ["P-06", pRule06],
]);
