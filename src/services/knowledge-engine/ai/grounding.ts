import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { AiSignal } from "@/domain/knowledge-engine/shared/ai-signals";
import type { GroundingSet, GroundingSetRequest } from "./types";

/**
 * `GroundingSetAssembler` — Architecture §9.1 `grounding.ts`.
 *
 * Knowledge Graph'tan yalnızca KG-kaynaklı doğrulanmış birimleri toplar
 * (AI Contract §3, §14.7). Grounding Set boşsa/yetersizse
 * `INSUFFICIENT_INPUT` döner (AI Contract §23.1) — dolgu/tahmin ÜRETMEZ.
 */
export interface GroundingSetAssembler {
  assemble(request: GroundingSetRequest): Promise<Result<GroundingSet, AiSignal>>;
}
