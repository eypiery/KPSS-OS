import type { ValidationResultKind } from "../shared/enums";
import type { ValidationLevel, ValidationNotEvaluated, ValidationRunResult, ValidationViolation } from "../shared/validation-report";
import type { ValidationEngine, ValidationInput, ValidationPhase, ValidationRegistry } from "./types";
import {
  runL1Syntax,
  runL2Structure,
  runL3Semantic,
  runL4Reference,
  runL5Graph,
  runL6Pedagogical,
  runL7Editorial,
  runL8Ai,
  runL9Governance,
} from "./levels";
import type { LevelRunResult } from "./executor";

/**
 * `ValidationPipeline` — Architecture §8.1 `engine.ts` (ordering, batch +
 * dependency-aware short-circuit, result assembly); frozen `ValidationEngine`
 * (Sprint 0 `types.ts`) arayüzünün gerçeklemesi.
 */

/** Validation §9.1: sabit, deterministik seviye sırası (L9 bu sprintte kayıtsız/etkisiz — bkz. `levels/l9-governance.ts`). */
const LEVEL_ORDER: readonly ValidationLevel[] = [
  "L1_SYNTAX",
  "L2_STRUCTURE",
  "L4_REFERENCE",
  "L5_GRAPH",
  "L3_SEMANTIC",
  "L6_PEDAGOGICAL",
  "L7_EDITORIAL",
  "L8_AI",
  "L9_GOVERNANCE",
];

const LEVEL_RUNNERS: Readonly<Record<ValidationLevel, (input: ValidationInput, registry: ValidationRegistry) => LevelRunResult>> = {
  L1_SYNTAX: runL1Syntax,
  L2_STRUCTURE: runL2Structure,
  L3_SEMANTIC: runL3Semantic,
  L4_REFERENCE: runL4Reference,
  L5_GRAPH: runL5Graph,
  L6_PEDAGOGICAL: runL6Pedagogical,
  L7_EDITORIAL: runL7Editorial,
  L8_AI: runL8Ai,
  L9_GOVERNANCE: runL9Governance,
};

/**
 * Validation §5 / Architecture §8.7 — faz başına **kümülatif** seviye
 * kümesi. Bir fazda çalışmayan seviye `not-evaluated` DEĞİLDİR (bağımlılık
 * kısa-devresi değildir); o faz o seviyeyi henüz **istemez** (§5.1 "ilgili
 * fazın kuralları"). Yalnızca listelenen seviyeler bu fazda çalışır.
 *
 * `publish`/`update`: kaynak "L1–L9 tam" der; `GOV · DoD`/fan-out bu
 * registry'de kayıtlı değildir (L9 kapsam dışı, yukarı bkz.) — bu, motor
 * DAVRANIŞINI değiştirmez (L9 zaten boş/etkisiz çalışır), yalnızca kayıt
 * defterinin bu sprintteki içerik sınırıdır.
 *
 * `deprecate` — Full Red Team Finding 15 (dürüstçe işaretlenir): Validation
 * §5'in kendi metni İKİ farklı okumaya izin verir. Paragraf metni "bir faz,
 * önceki fazın kurallarını KAPSAR (kümülatif)" der — bu, deprecate'in de
 * L1-L9'un TAMAMINI çalıştırması gerektiğini ima edebilir. AMA aynı §5'in
 * KENDİ tablosu deprecate satırında yalnızca "`GOV · DEPRECATE` + referans
 * etkisi (L4)" listeler — publish/update satırlarının "L1–L9 tam" ifadesiyle
 * KASITLI OLARAK farklı, dar bir küme. Bu iki okuma frozen belgenin
 * KENDİSİNDE çelişiyor; belgeyi değiştirmeden (RFC gerektirir, bkz. B-1
 * emsali) çözülemez. Motor, tablonun EXPLICIT/PER-FAZ satırını (genel
 * paragraftan daha spesifik) esas alır — gerekçe: deprecate, draft→
 * review→publish→update'in DOĞRUSAL ilerleyişinin bir PARÇASI değil, zaten
 * yayınlanmış (dolayısıyla L1-L9'u zaten geçmiş) bir içerik için AYRI bir
 * TERMİNAL geçiştir; L1-L3/L5-L8'i yeniden çalıştırmak bu fazın kendi
 * amacına (GOV·DEPRECATE + referans etkisi) hizmet etmez. Bu YORUM
 * seçimidir, belgedeki çelişkinin "doğru" cevabı değildir — kod burada
 * AÇIKÇA işaretler, sessizce varsaymaz. `GOV · DEPRECATE` kayıtsız
 * olduğundan bu fazda fiilen yalnızca L4 çalışır.
 */
const PHASE_LEVELS: Readonly<Record<ValidationPhase, ReadonlySet<ValidationLevel>>> = {
  draft: new Set<ValidationLevel>(["L1_SYNTAX", "L2_STRUCTURE", "L8_AI"]),
  review: new Set<ValidationLevel>([
    "L1_SYNTAX",
    "L2_STRUCTURE",
    "L4_REFERENCE",
    "L5_GRAPH",
    "L3_SEMANTIC",
    "L6_PEDAGOGICAL",
    "L7_EDITORIAL",
    "L8_AI",
  ]),
  publish: new Set<ValidationLevel>([
    "L1_SYNTAX",
    "L2_STRUCTURE",
    "L4_REFERENCE",
    "L5_GRAPH",
    "L3_SEMANTIC",
    "L6_PEDAGOGICAL",
    "L7_EDITORIAL",
    "L8_AI",
    "L9_GOVERNANCE",
  ]),
  update: new Set<ValidationLevel>([
    "L1_SYNTAX",
    "L2_STRUCTURE",
    "L4_REFERENCE",
    "L5_GRAPH",
    "L3_SEMANTIC",
    "L6_PEDAGOGICAL",
    "L7_EDITORIAL",
    "L8_AI",
    "L9_GOVERNANCE",
  ]),
  deprecate: new Set<ValidationLevel>(["L4_REFERENCE", "L9_GOVERNANCE"]),
};

/** Levels whose evaluation Validation §9.1.4 makes dependent on L4 Reference passing (Mandatory) for THIS entity. */
const L4_DEPENDENT_LEVELS = new Set<ValidationLevel>(["L5_GRAPH", "L3_SEMANTIC"]);

/**
 * `ValidationContext` — tek bir `run()` çağrısı boyunca biriken durum
 * (kullanıcı talimatındaki adlandırılmış bileşen). Domain katmanı §1.2
 * saflığını korur: yalnızca bellek-içi biriktirme, IO yok.
 */
export interface ValidationContext {
  readonly input: ValidationInput;
  readonly phase: ValidationPhase;
  readonly registry: ValidationRegistry;
  readonly violations: ValidationViolation[];
  readonly notEvaluated: ValidationNotEvaluated[];
  /** L1 Mandatory FAIL sonrası tüm sonraki seviyeleri bloklayan `VAL-####`, yoksa `null` (§9.1.4 tablo satır 2). */
  globalBlockedBy: string | null;
  /** L4 Mandatory FAIL sonrası yalnızca L5/L3'ü bloklayan `VAL-####`, yoksa `null` (§9.1.4 tablo satır 1). */
  l4BlockedBy: string | null;
}

function computeKind(violations: readonly ValidationViolation[]): ValidationResultKind {
  if (violations.some((v) => v.category === "mandatory")) return "fail";
  if (violations.some((v) => v.category === "warning")) return "warn";
  return "pass";
}

export class ValidationPipeline implements ValidationEngine {
  run(input: ValidationInput, phase: ValidationPhase, registry: ValidationRegistry): ValidationRunResult {
    const applicableLevels = PHASE_LEVELS[phase];

    const context: ValidationContext = {
      input,
      phase,
      registry,
      violations: [],
      notEvaluated: [],
      globalBlockedBy: null,
      l4BlockedBy: null,
    };

    for (const level of LEVEL_ORDER) {
      if (!applicableLevels.has(level)) continue;

      if (context.globalBlockedBy !== null) {
        context.notEvaluated.push({ level, blockedBy: context.globalBlockedBy });
        continue;
      }
      if (L4_DEPENDENT_LEVELS.has(level) && context.l4BlockedBy !== null) {
        context.notEvaluated.push({ level, blockedBy: context.l4BlockedBy });
        continue;
      }

      const result = LEVEL_RUNNERS[level](input, registry);
      context.violations.push(...result.violations);

      if (!result.allMandatoryPassed) {
        if (level === "L1_SYNTAX") {
          context.globalBlockedBy = result.firstMandatoryFailureCode;
        } else if (level === "L4_REFERENCE") {
          context.l4BlockedBy = result.firstMandatoryFailureCode;
        }
      }
    }

    return {
      kind: computeKind(context.violations),
      violations: context.violations,
      notEvaluated: context.notEvaluated,
      registryVersion: registry.version,
    };
  }
}
