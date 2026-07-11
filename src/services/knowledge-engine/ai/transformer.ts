import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { AiSignal } from "@/domain/knowledge-engine/shared/ai-signals";
import type { GeneratedBlockDraft, GroundingSet } from "./types";

/**
 * `ConstrainedTransformer` — Architecture §9.1 `transformer.ts`.
 *
 * "Constraint-level determinism" altında LLM'i çağırır (AI Contract
 * §1.6); YALNIZCA Grounding Set'i dönüştürür, dünya bilgisi
 * KATMAZ (AI Contract §14.1). Sağlayıcı değiştirilebilir çünkü sözleşme
 * sözcüksel değil kısıt-seviyelidir (Architecture §19 "AI provider").
 */
export interface ConstrainedTransformer {
  transform(groundingSet: GroundingSet, targetBlockType: string): Promise<Result<GeneratedBlockDraft, AiSignal>>;
}
