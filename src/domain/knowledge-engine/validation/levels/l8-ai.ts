import type { ValidationInput, ValidationRegistry } from "../types";
import { RuleExecutor, type LevelRunResult } from "../executor";

/**
 * L8 — AI (Validation §4.9, `AI · OC-*`/`PRE-*`/GROUND/DERIV/TRACE-SCOPE/
 * SIGNAL). "Yalnızca AI-üretimi içeriğe uygulanır" (§4.9) — bu kısıt
 * seviye çalıştırma orkestrasyonunda DEĞİL, her `AI · *` RuleFn'in kendi
 * içinde (`isAiContent()` geçişi, `rules/ai-rules.ts`) uygulanır: AI-
 * üretimi olmayan içerik için tüm L8 kuralları yapısal olarak PASS döner.
 * Bu, aynı AI-üretim geçişini iki katmanda (seviye + kural) yinelemeden
 * (DRY) §8.3'ün istediği "yalnızca AI çıktısı" davranışını sağlar.
 */
const executor = new RuleExecutor();

export function runL8Ai(input: ValidationInput, registry: ValidationRegistry): LevelRunResult {
  return executor.runLevel("L8_AI", input, registry);
}
