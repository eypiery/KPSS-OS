import type { ValidationInput, ValidationRegistry } from "../types";
import { RuleExecutor, type LevelRunResult } from "../executor";

/**
 * L4 — Reference (Validation §4.5, M-07/10 + `BT · SUP/DUP/DRV/REF`).
 * Bu seviyenin kısa-devre etkisi eşsizdir: bir Mandatory FAIL, L5 Graph
 * ve L3 Semantic'i bloklar (§9.1.4 tablo satır 1: "referans çözülmeden
 * anlam/grafik denetimi geçersizdir") — orkestrasyon `engine.ts`dedir.
 */
const executor = new RuleExecutor();

export function runL4Reference(input: ValidationInput, registry: ValidationRegistry): LevelRunResult {
  return executor.runLevel("L4_REFERENCE", input, registry);
}
