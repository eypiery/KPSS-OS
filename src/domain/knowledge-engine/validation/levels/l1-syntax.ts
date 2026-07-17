import type { ValidationInput, ValidationRegistry } from "../types";
import { RuleExecutor, type LevelRunResult } from "../executor";

/**
 * L1 — Syntax (Validation §4.2, S-01..05). Architecture §8.1: "levels/ —
 * one module per level". Bu seviyenin kısa-devre etkisi eşsizdir: bir
 * Mandatory FAIL, L2–L9'un TAMAMINI bloklar (§9.1.4 tablo satır 2) —
 * o orkestrasyon `engine.ts`de uygulanır, bu modül yalnızca seviyeyi
 * çalıştırır.
 */
const executor = new RuleExecutor();

export function runL1Syntax(input: ValidationInput, registry: ValidationRegistry): LevelRunResult {
  return executor.runLevel("L1_SYNTAX", input, registry);
}
