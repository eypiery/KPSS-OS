import type { ValidationInput, ValidationRegistry } from "../types";
import { RuleExecutor, type LevelRunResult } from "../executor";

/** L7 — Editorial (Validation §4.8, EG · F1-10/BLACKLIST/TONE/VOICE/SPELLING/TERM/ESCAPE/ER-1-8/ED-1-10). */
const executor = new RuleExecutor();

export function runL7Editorial(input: ValidationInput, registry: ValidationRegistry): LevelRunResult {
  return executor.runLevel("L7_EDITORIAL", input, registry);
}
