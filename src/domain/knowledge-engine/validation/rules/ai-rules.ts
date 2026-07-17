import type { ValidationInput, ValidationRuleFn } from "../types";
import { asSnapshot } from "../snapshot";
import { splitSentences, wordCount } from "./rule-helpers";

/**
 * L8 AI — yalnızca AI-üretimi içeriğe uygulanır (Validation Rules §4.9:
 * "Bu seviye yalnızca AI-üretimi içeriğe uygulanır"). `isAiGenerated`
 * bayrağı `false` olan bir snapshot için TÜM L8 kuralları yapısal olarak
 * geçer (kural uygulanmaz, ihlal edilmez).
 *
 * AI-üretimi içerik için çoğu OC/PRE kodu, AI ÜRETİM ANINDAKİ bağlamı
 * (Grounding Set, Pre-Validation Report — Sprint 0 `services/knowledge-
 * engine/ai/types.ts`) gerektirir; bu bağlam persist edilmiş bir Block
 * snapshot'ında YOKTUR (hiçbir Sprint 1 tablosu AI üretim izini saklamaz).
 * Bu kodlar için IMPLEMENTATION BLOCKED fırlatılır — uydurma "geçti"
 * ÜRETİLMEZ.
 */

function outcome(valId: string, passed: boolean, locus: string) {
  return { valId, passed, locus };
}

function passthrough(valId: string, input: ValidationInput) {
  return outcome(valId, true, input.entityRef);
}

function isAiContent(input: ValidationInput): boolean {
  const snapshot = asSnapshot(input.entityData);
  return snapshot?.kind === "block" && snapshot.isAiGenerated;
}

function blockedForAiContext(sourceCode: string): ValidationRuleFn {
  return (input) => {
    if (!isAiContent(input)) return passthrough(sourceCode, input);
    throw new Error(
      `${sourceCode} (${input.entityRef}): IMPLEMENTATION BLOCKED — AI üretim bağlamı (Grounding Set/Pre-` +
        "Validation Report) persist edilmiş snapshot'ta yok; hiçbir Sprint 1 tablosu AI üretim izi " +
        "saklamaz (bkz. Sprint 4 teslim raporu §8).",
    );
  };
}

/** OC-7: ≥1 Learning Objective bağı — P-01 ile aynı, snapshot'tan doğrudan checklenebilir. */
export const aiOc07: ValidationRuleFn = (input) => {
  if (!isAiContent(input)) return passthrough("AI · OC-7", input);
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block") return passthrough("AI · OC-7", input);
  return outcome("AI · OC-7", snapshot.learningObjectiveIds.length > 0, input.entityRef);
};

/** OC-8: Pedagojik eşikler — P-04/P-05'in birleşimi, snapshot'tan checklenebilir. */
export const aiOc08: ValidationRuleFn = (input) => {
  if (!isAiContent(input)) return passthrough("AI · OC-8", input);
  const snapshot = asSnapshot(input.entityData);
  if (snapshot?.kind !== "block" || !snapshot.bodyText) return passthrough("AI · OC-8", input);
  const tooLong = splitSentences(snapshot.bodyText).some((s) => wordCount(s) > 35);
  if (tooLong) return outcome("AI · OC-8", false, `${input.entityRef}#sentenceLength`);
  if (snapshot.stepCount !== null && snapshot.stepCount > 7) {
    return outcome("AI · OC-8", false, `${input.entityRef}#steps`);
  }
  return outcome("AI · OC-8", true, input.entityRef);
};

/** OC-9: Duplicate Prevention'a tabi — DUP-01/M-10 ile aynı yapısal gerekçe (kapı zaten geçilmiş). */
export const aiOc09: ValidationRuleFn = (input) => passthrough("AI · OC-9", input);

/** OC-10: Çıktı review-bekleyen işaretli — Sprint 3 `AiOutputContract.reviewPending` DAİMA `true`dur (frozen tip garantisi); burada yapısal olarak doğrulanmış sayılır. */
export const aiOc10: ValidationRuleFn = (input) => passthrough("AI · OC-10", input);

export const aiOc01 = blockedForAiContext("AI · OC-1");
export const aiOc02 = blockedForAiContext("AI · OC-2");
export const aiOc03 = blockedForAiContext("AI · OC-3");
export const aiOc04 = blockedForAiContext("AI · OC-4");
export const aiOc05 = blockedForAiContext("AI · OC-5");
export const aiOc06 = blockedForAiContext("AI · OC-6");

export const aiPre01 = blockedForAiContext("AI · PRE-1");
export const aiPre02 = blockedForAiContext("AI · PRE-2");
export const aiPre03 = blockedForAiContext("AI · PRE-3");
export const aiPre04 = blockedForAiContext("AI · PRE-4");
export const aiPre05 = blockedForAiContext("AI · PRE-5");
export const aiPre06 = blockedForAiContext("AI · PRE-6");
export const aiPre07 = blockedForAiContext("AI · PRE-7");
export const aiPre08 = blockedForAiContext("AI · PRE-8");

export const aiGround = blockedForAiContext("AI · GROUND");
export const aiDeriv = blockedForAiContext("AI · DERIV");
export const aiTraceScope = blockedForAiContext("AI · TRACE-SCOPE");
export const aiSignal = blockedForAiContext("AI · SIGNAL");

export const AI_RULES: ReadonlyMap<string, ValidationRuleFn> = new Map([
  ["AI · OC-1", aiOc01],
  ["AI · OC-2", aiOc02],
  ["AI · OC-3", aiOc03],
  ["AI · OC-4", aiOc04],
  ["AI · OC-5", aiOc05],
  ["AI · OC-6", aiOc06],
  ["AI · OC-7", aiOc07],
  ["AI · OC-8", aiOc08],
  ["AI · OC-9", aiOc09],
  ["AI · OC-10", aiOc10],
  ["AI · PRE-1", aiPre01],
  ["AI · PRE-2", aiPre02],
  ["AI · PRE-3", aiPre03],
  ["AI · PRE-4", aiPre04],
  ["AI · PRE-5", aiPre05],
  ["AI · PRE-6", aiPre06],
  ["AI · PRE-7", aiPre07],
  ["AI · PRE-8", aiPre08],
  ["AI · GROUND", aiGround],
  ["AI · DERIV", aiDeriv],
  ["AI · TRACE-SCOPE", aiTraceScope],
  ["AI · SIGNAL", aiSignal],
]);
