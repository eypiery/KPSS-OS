import type { ValidationLevel, ValidationViolation } from "../shared/validation-report";
import type { ValidationInput, ValidationRegistry } from "./types";
import { ALL_RULE_FUNCTIONS } from "./rules";

/**
 * `RuleExecutor` — Architecture §8.1 `engine.ts` bileşeninin seviye-yürütme
 * birimi; Validation §9.1.2 (batch) ve §9.2 (seviye-içi kanonik-ID sırası)
 * gerçeklemesi.
 *
 * Yalnızca TEK bir seviyeyi çalıştırır: registry'den o seviyenin kural
 * kayıtlarını (`sourceCode` sırasıyla, zaten `RuleRegistry` tarafından
 * sıralanmış) okur, her biri için `ALL_RULE_FUNCTIONS`teki implementasyonu
 * çağırır ve `outcome.valId` (kaynak kod, ör. "M-01") alanını registry
 * aracılığıyla `VAL-####` immutable audit koduna çevirir (Validation
 * §7.0.1: audit kayıtları yalnızca `VAL-####` referans alır).
 *
 * Seviyeler-ARASI bağımlılık/kısa-devre KARARI burada verilmez — bu saf
 * bir tek-seviye yürütücüdür; sıralama ve kısa-devre orkestrasyonu
 * `engine.ts`nindir (Validation §9.1.4 tek bir seviyenin sorumluluğu
 * değildir, tüm koşunun sorumluluğudur).
 */
export interface LevelRunResult {
  readonly level: ValidationLevel;
  readonly violations: readonly ValidationViolation[];
  /** Bu seviyede en az bir Mandatory kural FAIL verdi mi (Validation §9.1.4 kısa-devre tetikleyicisi). */
  readonly allMandatoryPassed: boolean;
  /** İlk (kanonik-ID sırasındaki) Mandatory FAIL'in `VAL-####` kodu — kısa-devre'nin `blockedBy` alanı için (§9.1.4.1). `null` ise bu seviyede Mandatory FAIL yok. */
  readonly firstMandatoryFailureCode: string | null;
}

export class RuleExecutor {
  runLevel(level: ValidationLevel, input: ValidationInput, registry: ValidationRegistry): LevelRunResult {
    const descriptors = registry.listByLevel(level);
    const violations: ValidationViolation[] = [];
    let allMandatoryPassed = true;
    let firstMandatoryFailureCode: string | null = null;

    for (const descriptor of descriptors) {
      const ruleFn = ALL_RULE_FUNCTIONS.get(descriptor.sourceCode);
      if (!ruleFn) {
        throw new Error(
          `RuleExecutor (${level}): "${descriptor.sourceCode}" (${descriptor.valId}) registry'de kayıtlı ama ` +
            "rules/ altında bir RuleFn implementasyonu yok — IMPLEMENTATION BLOCKED.",
        );
      }

      const outcome = ruleFn(input, registry);
      if (outcome.passed) continue;

      violations.push({
        code: descriptor.valId,
        level: descriptor.level,
        category: descriptor.category,
        locus: outcome.locus ?? input.entityRef,
      });

      if (descriptor.category === "mandatory") {
        allMandatoryPassed = false;
        if (firstMandatoryFailureCode === null) firstMandatoryFailureCode = descriptor.valId;
      }
    }

    return { level, violations, allMandatoryPassed, firstMandatoryFailureCode };
  }
}
