import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Architecture §18.4 "Verification of this architecture": "...no rule
 * content is duplicated from a source document into code (rules load from
 * the seeded registry)."
 *
 * Sprint 5, pedagojik eşikleri (§11.2/§11.3/§5.3) `density.ts`/
 * `cognitive-load.ts`/`bloom-verb.ts`e kanonikleştirdi ve `p-rules.ts`i
 * (Sprint 4) bunlara delege edecek şekilde YENİDEN düzenledi (Sprint 5
 * teslim raporu §3/§4). Bu test o ayrımın KALICI olduğunu doğrular:
 * (1) her eşik sabiti TEK bir modülde tanımlıdır, (2) `p-rules.ts` bu
 * sabitleri IMPORT eder, kendi satır-içi kopyasını TAŞIMAZ.
 *
 * Kaynak metni okur (çalışma-zamanı değil) — bu, "duplication yok" gibi
 * negatif bir iddiayı somut, tekrarlanabilir biçimde denetlemenin tek
 * pratik yoludur.
 */

const DOMAIN_DIR = join(process.cwd(), "src/domain/knowledge-engine");

function readSource(relativePath: string): string {
  return readFileSync(join(DOMAIN_DIR, relativePath), "utf-8");
}

describe("Pedagojik eşik sabitleri — tek SSoT, kod içinde çoğaltma yok (Architecture §18.4)", () => {
  it("her kanonik sabit TAM OLARAK bir modülde tanımlıdır (density.ts / cognitive-load.ts)", () => {
    const density = readSource("density.ts");
    const cognitiveLoad = readSource("cognitive-load.ts");
    const combined = `${density}\n${cognitiveLoad}`;

    const canonicalConstants = [
      "DENSITY_MIN_RATIO",
      "MAX_NEW_CONCEPTS_PER_BLOCK",
      "MAX_SENTENCES_PER_PARAGRAPH",
      "MAX_WORDS_PER_SENTENCE_HARD",
      "MAX_WORDS_PER_SENTENCE_RECOMMENDED",
      "MAX_PROCEDURE_STEPS",
    ];

    for (const name of canonicalConstants) {
      const definitionPattern = new RegExp(`export const ${name}\\s*=`, "g");
      const matches = combined.match(definitionPattern) ?? [];
      expect(matches, `${name} tam olarak 1 kez tanımlı olmalı`).toHaveLength(1);
    }
  });

  it("p-rules.ts kanonik yardımcıları IMPORT eder (density/cognitive-load/bloom-verb)", () => {
    const pRules = readSource("validation/rules/p-rules.ts");

    expect(pRules).toMatch(/import\s*\{\s*meetsDensityRatio\s*\}\s*from\s*["']\.\.\/\.\.\/density["']/);
    expect(pRules).toMatch(
      /import\s*\{[^}]*exceedsNewConceptLimit[^}]*\}\s*from\s*["']\.\.\/\.\.\/cognitive-load["']/,
    );
    expect(pRules).toMatch(/import\s*\{\s*isBannedActionVerb\s*\}\s*from\s*["']\.\.\/\.\.\/bloom-verb["']/);
  });

  it("p-rules.ts KENDİ satır-içi eşik/fiil kopyasını TAŞIMAZ (Sprint 4 interim kopyaları kaldırıldı)", () => {
    const pRules = readSource("validation/rules/p-rules.ts");

    // Sprint 4'ün interim satır-içi kopyaları: %80 yoğunluk sabiti, 35-kelime sınırı,
    // 8 öğeli yasak fiil kümesi, dolgu-cümle açıcı dizisi. Hiçbiri BURADA tekrar
    // TANIMLANMAMALI (yalnızca import edilen fonksiyonlar KULLANILIR).
    expect(pRules).not.toMatch(/const\s+BANNED_LEARNING_OBJECTIVE_VERBS/);
    expect(pRules).not.toMatch(/const\s+FILLER_SENTENCE_OPENERS/);
    expect(pRules).not.toMatch(/>\s*35\b/); // satır-içi "35 kelime" eşiği yeniden yazılmamış
    expect(pRules).not.toMatch(/>=\s*0\.8\b/); // satır-içi "%80" eşiği yeniden yazılmamış
  });

  it("Bloom fiil listeleri (§5.3) yalnızca bloom-verb.ts'te tanımlıdır", () => {
    const bloomVerb = readSource("bloom-verb.ts");
    const pRules = readSource("validation/rules/p-rules.ts");

    expect(bloomVerb).toMatch(/export const ALLOWED_VERBS_BY_LEVEL|const ALLOWED_VERBS_BY_LEVEL/);
    expect(pRules).not.toMatch(/["']tanımlar["']|["']hesaplar["']/); // izinli fiil listesi p-rules'ta yeniden yazılmamış
  });
});
