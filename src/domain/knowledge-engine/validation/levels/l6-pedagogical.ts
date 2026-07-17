import type { ValidationInput, ValidationRegistry } from "../types";
import { RuleExecutor, type LevelRunResult } from "../executor";

/** L6 — Pedagogical (Validation §4.7, P-01..06). */
const executor = new RuleExecutor();

export function runL6Pedagogical(input: ValidationInput, registry: ValidationRegistry): LevelRunResult {
  return executor.runLevel("L6_PEDAGOGICAL", input, registry);
}
