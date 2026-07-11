import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { AiSignal } from "@/domain/knowledge-engine/shared/ai-signals";
import type { AiOutputContract, GeneratedBlockDraft, PreValidationReport } from "./types";

/**
 * `OutputContractAssembler` — Architecture §9.1 `outputContract.ts`;
 * AI Contract §26 (OC-1..10).
 *
 * OC-10 asla kaldırılamaz: AI kendi çıktısının geçerliliğini "onaylı"
 * ilan EDEMEZ; çıktı daima insan review + sistem validation'a tabi olarak
 * işaretlenir (AI Contract §26.2; §2.1, §20.2 — AI durum geçişini
 * kendisi yapamaz).
 */
export interface OutputContractAssembler {
  assemble(draft: GeneratedBlockDraft, preValidation: PreValidationReport): Result<AiOutputContract, AiSignal>;
}
