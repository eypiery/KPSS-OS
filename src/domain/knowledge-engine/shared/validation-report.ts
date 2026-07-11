import type { ValidationResultKind } from "./enums";

/**
 * Knowledge Engine — doğrulama sonucu şekli.
 *
 * Technical Architecture §17: "A validation run returns a structured
 * `{ kind: pass|warn|fail, violations: [{ code, level, category, locus }],
 * notEvaluated: [...] }`. 'Invalid' without codes is forbidden (Content
 * Spec §15.5)." Bu dosya yalnızca o şekli tanımlar; kural *içeriğini*
 * (hangi VAL-#### kodunun ne anlama geldiği) barındırmaz — kural içeriği
 * seed edilen `validation_rule` kayıt defterinden okunur (Architecture
 * §4.2, §8.1 `registry.ts`), burada tekrarlanmaz (Validation
 * "Zero New Rules").
 */

/** Validation §4.1 — dokuz sabit seviye */
export const VALIDATION_LEVEL_VALUES = [
  "L1_SYNTAX",
  "L2_STRUCTURE",
  "L3_SEMANTIC",
  "L4_REFERENCE",
  "L5_GRAPH",
  "L6_PEDAGOGICAL",
  "L7_EDITORIAL",
  "L8_AI",
  "L9_GOVERNANCE",
] as const;
export type ValidationLevel = (typeof VALIDATION_LEVEL_VALUES)[number];

/** Validation §6 — kategori → yaptırım (Architecture §8.5) */
export const VALIDATION_CATEGORY_VALUES = ["mandatory", "warning", "informational"] as const;
export type ValidationCategory = (typeof VALIDATION_CATEGORY_VALUES)[number];

/** Validation §11.1: ihlaller kod olmadan raporlanamaz (Content Spec §15.5) */
export interface ValidationViolation {
  /** `VAL-####` — Validation §7.0 immutable audit id (seeded registry'den) */
  readonly code: string;
  readonly level: ValidationLevel;
  readonly category: ValidationCategory;
  /** İhlalin bulunduğu yer (alan/blok/kenar referansı) */
  readonly locus: string;
}

/** Validation §9.1.4 / §9.1.4.1 — bağımlılık nedeniyle değerlendirilmeyen kurallar, "silently passed" DEĞİLDİR */
export interface ValidationNotEvaluated {
  readonly level: ValidationLevel;
  /** Değerlendirmeyi bloklayan kuralın `VAL-####` kodu */
  readonly blockedBy: string;
}

/** Validation §11.4: aynı içerik + aynı registry sürümü ⇒ bayt-eşit ihlal kümesi */
export interface ValidationRunResult {
  readonly kind: ValidationResultKind;
  readonly violations: readonly ValidationViolation[];
  readonly notEvaluated: readonly ValidationNotEvaluated[];
  /** Validation §16.3 — sonucun damgalandığı registry sürümü */
  readonly registryVersion: string;
}
