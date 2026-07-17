import { ALL_RULE_DESCRIPTORS, REGISTRY_VERSION } from "./registry-data";
import { RuleRegistry } from "./registry";

/**
 * `RuleLoader` — Architecture §4.2/§8.1: "the `validation_rule` mapping
 * … is seeded/updated as part of release" from the Validation Rules
 * registry, "through the existing `src/db/seed` mechanism".
 *
 * IMPLEMENTATION BLOCKED (kısmi — yalnızca DB-destekli yükleme yolu):
 * production'da bu loader'ın `validation_rule` TABLOSUNDAN okuması
 * gerekir (Architecture §4.2). Ancak hiçbir frozen repository
 * `validation_rule`i okuyan bir metot sunmaz (Sprint 2/3'te aynı kök
 * nedenle defalarca raporlandı — ör. `GovernanceService.grantException`).
 * Bu sprintte repository/service DEĞİŞTİRİLEMEZ; bu yüzden `RuleLoader`,
 * `registry-data.ts`teki STATİK transkripsiyonu kaynak alır — bu,
 * Validation_Rules.md §4 tablolarının birebir (hard-code edilmiş kural
 * İÇERİĞİ değil, yalnızca ID/seviye/kategori METADATA'sı) kopyasıdır.
 * `RuleLoader` arayüzü, gelecekte bir `ValidationRuleRepository` eklendiğinde
 * yalnızca `loadFromDescriptors`e geçilen kaynağın değişmesiyle DB-destekli
 * hâle getirilebilecek şekilde tasarlanmıştır (bağımlılık enjeksiyonu).
 */
export interface RuleLoader {
  load(): RuleRegistry;
}

/** Statik (registry-data.ts) kaynaktan yükler — bkz. yukarıdaki IMPLEMENTATION BLOCKED notu. */
export class StaticRuleLoader implements RuleLoader {
  load(): RuleRegistry {
    return new RuleRegistry(REGISTRY_VERSION, ALL_RULE_DESCRIPTORS);
  }
}
