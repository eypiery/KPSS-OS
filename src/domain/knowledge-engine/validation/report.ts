import type { ValidationResultKind } from "../shared/enums";
import type { ValidationCategory, ValidationLevel, ValidationRunResult } from "../shared/validation-report";
import type { ValidationRegistry } from "./types";

/**
 * `report.ts` — Architecture §8.1: "PASS/WARN/FAIL/not-evaluated + violated
 * codes + loci". Sprint 0'ın frozen `ValidationRunResult` (`shared/
 * validation-report.ts`) zaten bu SÖZLEŞMENİN kendisidir — bu dosya onu
 * DEĞİŞTİRMEZ, yalnızca insan/audit-okunur bir SUNUM sarmalayıcısı üretir
 * (Content Spec §1.4 / AIContract §26.1: "serialization format bir
 * implementasyon seçimidir, frozen belgeler onu dayatmaz").
 *
 * Kullanıcı talimatındaki "ValidationReport/ValidationSummary/
 * ValidationMessage/ValidationResult/ValidationIssue" adlandırması burada
 * şöyle eşlenir: `ValidationResult` = frozen `ValidationRunResult`,
 * `ValidationIssue` = frozen `ValidationViolation` (Sprint 0, DEĞİŞMEDİ);
 * `ValidationReport`/`Summary`/`Message` bunların üzerine kurulan SUNUM
 * katmanıdır (bkz. Sprint 4 teslim raporu §8, açık isim eşlemesi notu).
 */

/** Tek bir ihlalin insan-okunur sunumu: `VAL-####` (audit) + kaynak kod (natural key, §7.1) birlikte. */
export interface ValidationMessage {
  readonly code: string;
  readonly sourceCode: string | null;
  readonly level: ValidationLevel;
  readonly category: ValidationCategory;
  readonly locus: string;
}

/** Validation §11.1 "genel sonuç" + seviye/kategori kırılımı — motor sonucunun sayısal özeti. */
export interface ValidationSummary {
  readonly kind: ValidationResultKind;
  readonly totalViolations: number;
  readonly mandatoryFailCount: number;
  readonly warningCount: number;
  readonly informationalCount: number;
  readonly notEvaluatedCount: number;
  readonly violationCountByLevel: Readonly<Partial<Record<ValidationLevel, number>>>;
}

export interface ValidationReport {
  readonly result: ValidationRunResult;
  readonly summary: ValidationSummary;
  readonly messages: readonly ValidationMessage[];
}

function summarize(result: ValidationRunResult): ValidationSummary {
  const violationCountByLevel: Partial<Record<ValidationLevel, number>> = {};
  let mandatoryFailCount = 0;
  let warningCount = 0;
  let informationalCount = 0;

  for (const violation of result.violations) {
    violationCountByLevel[violation.level] = (violationCountByLevel[violation.level] ?? 0) + 1;
    if (violation.category === "mandatory") mandatoryFailCount += 1;
    else if (violation.category === "warning") warningCount += 1;
    else informationalCount += 1;
  }

  return {
    kind: result.kind,
    totalViolations: result.violations.length,
    mandatoryFailCount,
    warningCount,
    informationalCount,
    notEvaluatedCount: result.notEvaluated.length,
    violationCountByLevel,
  };
}

/** `ValidationRunResult`i (frozen) insan/audit-okunur bir `ValidationReport`a çevirir — kural içeriği ÜRETMEZ, yalnızca sunar. */
export function buildValidationReport(result: ValidationRunResult, registry: ValidationRegistry): ValidationReport {
  const messages: ValidationMessage[] = result.violations.map((violation) => ({
    code: violation.code,
    sourceCode: registry.resolve(violation.code)?.sourceCode ?? null,
    level: violation.level,
    category: violation.category,
    locus: violation.locus,
  }));

  return {
    result,
    summary: summarize(result),
    messages,
  };
}
