import type { GeneratedBlockDraft, GroundingSet, PreValidationReport } from "./types";

/**
 * `PreValidator` — Architecture §9.1 `preValidation.ts`; AI Contract §19.
 *
 * Sistem validation'ının (anayasa §15) YERİNE GEÇMEZ; onu besler ve
 * gereksiz FAIL'i azaltır. Deterministiktir: aynı çıktı, aynı kontrolleri
 * her seferinde aynı sonuçla verir (AI Contract §19.2).
 */
export interface PreValidator {
  run(draft: GeneratedBlockDraft, groundingSet: GroundingSet): PreValidationReport;
}
