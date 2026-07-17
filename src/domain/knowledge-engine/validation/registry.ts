import type { ValidationLevel } from "../shared/validation-report";
import type { ValidationRegistry, ValidationRuleDescriptor } from "./types";

/**
 * `RuleRegistry` — `ValidationRegistry`in (Sprint 0, frozen) gerçeklemesi.
 *
 * Architecture §8.1 `registry.ts`: "VAL-#### ↔ source code, level,
 * category, overridable (loaded from validation_rule)". Kural İÇERİĞİ
 * taşımaz, yalnızca eşleme taşır (Validation "Zero New Rules"). Bu sınıf
 * salt-okunur, IO'suz bir arama yapısıdır — verinin NEREDEN geldiği
 * `RuleLoader`in işidir (bkz. `loader.ts`).
 */
export class RuleRegistry implements ValidationRegistry {
  readonly version: string;
  private readonly byValId: ReadonlyMap<string, ValidationRuleDescriptor>;
  private readonly bySourceCode: ReadonlyMap<string, ValidationRuleDescriptor>;
  private readonly byLevel: ReadonlyMap<ValidationLevel, readonly ValidationRuleDescriptor[]>;

  constructor(version: string, descriptors: readonly ValidationRuleDescriptor[]) {
    this.version = version;

    const byValId = new Map<string, ValidationRuleDescriptor>();
    const bySourceCode = new Map<string, ValidationRuleDescriptor>();
    const byLevel = new Map<ValidationLevel, ValidationRuleDescriptor[]>();

    for (const descriptor of descriptors) {
      if (byValId.has(descriptor.valId)) {
        throw new Error(`RuleRegistry: yinelenen VAL-#### kimliği "${descriptor.valId}".`);
      }
      byValId.set(descriptor.valId, descriptor);
      bySourceCode.set(descriptor.sourceCode, descriptor);
      const levelList = byLevel.get(descriptor.level) ?? [];
      levelList.push(descriptor);
      byLevel.set(descriptor.level, levelList);
    }

    // Seviye-içi sıra: kanonik ID'ye göre deterministik (Validation §9.2).
    // "Kanonik ID = kaynak koddur" (§4 kayıt defteri okuma notu) — VAL-####
    // immutable audit id'dir, sıralama anahtarı DEĞİLDİR (§7.0).
    for (const [level, list] of byLevel) {
      byLevel.set(
        level,
        [...list].sort((a, b) => a.sourceCode.localeCompare(b.sourceCode)),
      );
    }

    this.byValId = byValId;
    this.bySourceCode = bySourceCode;
    this.byLevel = byLevel;
  }

  resolve(valId: string): ValidationRuleDescriptor | undefined {
    return this.byValId.get(valId);
  }

  /** Frozen arayüzün ötesinde ek yardımcı — kaynak koddan (natural key) arama (Validation §7.1). */
  resolveBySourceCode(sourceCode: string): ValidationRuleDescriptor | undefined {
    return this.bySourceCode.get(sourceCode);
  }

  listByLevel(level: ValidationLevel): readonly ValidationRuleDescriptor[] {
    return this.byLevel.get(level) ?? [];
  }

  listAll(): readonly ValidationRuleDescriptor[] {
    return [...this.byValId.values()].sort((a, b) => a.valId.localeCompare(b.valId));
  }
}
