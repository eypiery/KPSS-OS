import type { ValidationCategory, ValidationLevel, ValidationRunResult } from "../shared/validation-report";

/**
 * Knowledge Engine — Validation Engine sözleşmeleri.
 *
 * Technical Architecture §8: "Translates Validation_Rules.md into runtime
 * modules. The engine runs and positions rules; it owns none and invents
 * none (Validation §'Zero New Rules', §17.4.0 Authority Boundary)."
 *
 * Bu dosya yalnızca ARAYÜZLERİ tanımlar (Sprint 0, madde 16). Gerçek kural
 * fonksiyonları (`rules/`, `levels/` — Architecture §8.1) ve seed edilmiş
 * registry içeriği bu sprintin kapsamı DIŞINDADIR (madde 23: iş kuralı
 * yazılmaz). `ValidationEngine` saf/IO'suz kalır (§1.2 domain katmanı
 * kuralı); entity'yi yüklemek ve sonucu kalıcı kılmak `ValidationService`
 * (services katmanı) sorumluluğudur.
 */

/** Validation §5; Architecture §8.7 — beş yaşam döngüsü fazı, kümülatif seviye kümesiyle */
export const VALIDATION_PHASE_VALUES = ["draft", "review", "publish", "update", "deprecate"] as const;
export type ValidationPhase = (typeof VALIDATION_PHASE_VALUES)[number];

/** Validation §7.0 — `VAL-####` ↔ kaynak kod eşlemesi. Registry KURAL İÇERİĞİ taşımaz, yalnızca eşleme. */
export interface ValidationRuleDescriptor {
  readonly valId: string;
  readonly sourceCode: string;
  readonly level: ValidationLevel;
  readonly category: ValidationCategory;
  readonly overridable: boolean;
}

/**
 * Seed edilen kayıt defteri erişimi (Architecture §4.2, §8.1 `registry.ts`).
 * İçerik `validation_rule` tablosundan gelir — burada asla hardcode edilmez.
 */
export interface ValidationRegistry {
  readonly version: string;
  resolve(valId: string): ValidationRuleDescriptor | undefined;
  listByLevel(level: ValidationLevel): readonly ValidationRuleDescriptor[];
}

/** Doğrulanacak varlığın saf (IO'suz) temsili — Sprint 1+'da agregat-özel tiplerle daraltılır */
export interface ValidationInput {
  readonly entityRef: string;
  readonly entityData: unknown;
}

/**
 * Tek bir kuralın saf değerlendirme fonksiyonu. Domain katmanı §1.2
 * gereği IO içermez; aynı girdi + aynı registry sürümü ⇒ aynı sonuç
 * (Validation §11.4 determinism guarantee).
 */
export type ValidationRuleFn = (input: ValidationInput, registry: ValidationRegistry) => ValidationRuleOutcome;

export interface ValidationRuleOutcome {
  readonly valId: string;
  readonly passed: boolean;
  readonly locus?: string;
}

/**
 * `ValidationEngine` — Architecture §8.1 `engine.ts`.
 *
 * Sabit çalışma sırası (§8.3): L1 → L2 → L4 → L5 → L3 → L6 → L7 →
 * L8 (yalnızca AI çıktısı) → L9. Bağımlılık-farkında kısa devre
 * ZORUNLUDUR: bir önkoşul FAIL ise bağımlı seviyeler
 * `not-evaluated (blocked by <VAL-####>)` olarak raporlanır — asla
 * sessizce PASS sayılmaz (§9.1.4, §9.1.4.1).
 */
export interface ValidationEngine {
  run(input: ValidationInput, phase: ValidationPhase, registry: ValidationRegistry): ValidationRunResult;
}
