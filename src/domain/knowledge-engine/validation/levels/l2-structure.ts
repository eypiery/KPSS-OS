import type { ValidationInput, ValidationRegistry } from "../types";
import { RuleExecutor, type LevelRunResult } from "../executor";

/**
 * L2 — Structure (Validation §4.3, `BT · PLN-*`/`PRJ-*`/`nesting`).
 *
 * Spesifikasyonun §9.1.4 tablosu, bir L2 FAIL'in "o tipe özgü L3/L6/L7
 * kuralları"nı bloklamasını öngörür — ancak bu tetikleyici, tip-özel
 * `BT · <tip>-**` ailesinin kendisidir (Block Types §6–§10, 100'den
 * fazla kod). O aile, registry-data.ts'nin kendi DRY notunda kasıtlı
 * olarak transkribe EDİLMEDİ (Validation §4.1 kayıt defteri notu:
 * "aile olarak referanslanır, birebir kopyalanmaz"). Bu registry'de
 * yalnızca universal L2 kuralları (PLN-01/02, PRJ-01/02, nesting)
 * kayıtlıdır ve hiçbiri tip-özeldir; dolayısıyla bu kısa-devre dalının
 * tetikleyicisi bu sprintin kapsamında YAPISAL OLARAK yoktur (bkz.
 * Sprint 4 teslim raporu §8) — burada spekülatif bir mekanizma
 * KURULMAZ (uydurma kural yok).
 */
const executor = new RuleExecutor();

export function runL2Structure(input: ValidationInput, registry: ValidationRegistry): LevelRunResult {
  return executor.runLevel("L2_STRUCTURE", input, registry);
}
