import type { ValidationInput, ValidationRegistry } from "../types";
import { RuleExecutor, type LevelRunResult } from "../executor";

/**
 * L3 — Semantic (Validation §4.4, M-03/04/05/06/09). Çalışma sırasında
 * L4/L5'ten SONRA gelir (§9.1: "...L4 → L5 → L3 → L6..."); bir L4
 * Mandatory FAIL bu seviyeyi bloklar (§9.1.4 tablo satır 1) — orkestrasyon
 * `engine.ts`dedir.
 */
const executor = new RuleExecutor();

export function runL3Semantic(input: ValidationInput, registry: ValidationRegistry): LevelRunResult {
  return executor.runLevel("L3_SEMANTIC", input, registry);
}
