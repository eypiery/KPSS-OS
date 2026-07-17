import type { ValidationInput, ValidationRegistry } from "../types";
import { RuleExecutor, type LevelRunResult } from "../executor";

/**
 * L9 — Governance (Validation §4.10, `GOV · OWNER/STATE/REVIEW/DoD/REVAL/
 * DEPRECATE/RATIFY`).
 *
 * Bu sprintin KAPSAM SINIRI (registry-data.ts): kullanıcı talimatı
 * "L1...L8"tir; L9 bu sprintin adlandırılmış grupları arasında değildir
 * ve `GOV · *` kodları `registry-data.ts`de transkribe EDİLMEDİ. Bu modül
 * yalnızca Architecture §8.1'in "levels/ — one module per level (L1…L9)"
 * yapısal simetrisini korumak için var; `registry.listByLevel("L9_GOVERNANCE")`
 * boş döner (kayıtlı kural yok), dolayısıyla bu her zaman sıfır ihlal/sıfır
 * not-evaluated ile sonuçlanan YAPISAL OLARAK ETKİSİZ bir çağrıdır —
 * uydurma bir GOV davranışı ÜRETİLMEZ (bkz. Sprint 4 teslim raporu §8).
 */
const executor = new RuleExecutor();

export function runL9Governance(input: ValidationInput, registry: ValidationRegistry): LevelRunResult {
  return executor.runLevel("L9_GOVERNANCE", input, registry);
}
