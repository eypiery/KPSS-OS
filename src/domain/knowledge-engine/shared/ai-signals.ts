/**
 * Knowledge Engine — AI kapalı sinyal kümesi.
 *
 * AI Authoring Contract §21; Technical Architecture §9.5: "Failure is
 * expressed only as ... These are not content: they are blocked at the
 * Review entry gate (`EN-7` hard gate) and routed to the input/owner
 * side, never into the review queue." Serbest metin hata YASAKTIR
 * (AI Contract §21.1) — bu birebir kapalı kümedir, genişletilemez.
 */

function makeGuard<T extends string>(values: readonly T[]) {
  return (value: string): value is T => (values as readonly string[]).includes(value);
}

export const AI_SIGNAL_VALUES = [
  "INSUFFICIENT_INPUT",
  "UNRESOLVED_REFERENCE",
  "CONFLICTING_FACTS",
  "TYPE_CONSTRAINT_VIOLATION",
  "OUT_OF_SCOPE",
] as const;

export type AiSignal = (typeof AI_SIGNAL_VALUES)[number];
export const isAiSignal = makeGuard(AI_SIGNAL_VALUES);
