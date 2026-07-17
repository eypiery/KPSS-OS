import type { ValidationInput, ValidationRegistry } from "../types";
import { RuleExecutor, type LevelRunResult } from "../executor";

/** L5 — Graph (Validation §4.6, M-01/02/08). L4 Reference'a bağımlıdır (bkz. `l4-reference.ts`); bu modül yalnızca seviyeyi çalıştırır. */
const executor = new RuleExecutor();

export function runL5Graph(input: ValidationInput, registry: ValidationRegistry): LevelRunResult {
  return executor.runLevel("L5_GRAPH", input, registry);
}
