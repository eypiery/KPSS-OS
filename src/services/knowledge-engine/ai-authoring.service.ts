import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { AiOutputContract, AiFailure, GroundingSetRequest } from "./ai/types";

/**
 * `AiAuthoringService` — Technical Architecture §6, §9.2.
 *
 * Tek-blok, kapalı üretim döngüsünü orkestre eder:
 * GROUNDING SET → DUPLICATE PREVENTION CHECK → CONSTRAINED GENERATION →
 * TRACEABILITY binding → PRE-VALIDATION → OUTPUT | SIGNAL →
 * SYSTEM VALIDATION (L1–L8) → HUMAN REVIEW (zorunlu).
 *
 * AI Contract §2, §28: facts/edges/concepts/state YARATAMAZ; kendi
 * kendini ONAYLAYAMAZ. Bu servisin döndürdüğü `AiOutputContract` her
 * zaman `reviewPending: true` taşır (OC-10).
 */
export interface AiAuthoringService {
  produce(request: GroundingSetRequest): Promise<Result<AiOutputContract, AiFailure>>;
}
