import { and, desc, eq, inArray } from "drizzle-orm";
import { validationResult, validationRule } from "@/db/schema";
import { ValidationResultId } from "@/domain/knowledge-engine/shared/ids";
import type { ValidationRunResult, ValidationViolation } from "@/domain/knowledge-engine/shared/validation-report";
import type { SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import type { ValidationResultRepository } from "../validation-result.repository";
import type { KeTransaction } from "../transaction";
import { resolveExecutor, type KeExecutor } from "./executor";

type ValidationResultRow = typeof validationResult.$inferSelect;

/**
 * `validation_result` (Sprint 1) yalnızca `violated_codes[]`/`loci[]`
 * (paralel diziler) ve `registry_version` saklar — Architecture §3.3'ün
 * kendi tasarımı gereği (Zero New Rules / SSoT): kural İÇERİĞİ (level,
 * category) `validation_rule`de yaşar, burada ÇOĞALTILMAZ. Bu yüzden okuma
 * yolu, her ihlal kodunu `validation_rule.val_id` ile eşleştirerek
 * `level`/`category`yi YENİDEN KURAR.
 *
 * Varsayılan (bu repository'nin icat ettiği bir kural değil, yapısal bir
 * zorunluluk): bir ihlal kodu yalnızca seed edilmiş registry'den okunan bir
 * kuralın üretebileceği bir koddur (gelecekteki Validation Engine, kodları
 * yalnızca `validation_rule`den okuyarak üretir) — yani `violated_codes`
 * içindeki her kod `validation_rule`de bulunmalıdır. Bu tutarsızsa (kayıt
 * defteri henüz seed edilmemiş/kod silinmiş), bu bir veri bütünlüğü
 * hatasıdır ve sessizce yutulmaz — açık biçimde fırlatılır.
 */
async function enrichViolations(
  executor: KeExecutor,
  codes: readonly string[],
  loci: readonly string[],
): Promise<readonly ValidationViolation[]> {
  if (codes.length === 0) return [];
  const ruleRows = await executor.select().from(validationRule).where(inArray(validationRule.valId, [...codes]));
  const ruleByCode = new Map(ruleRows.map((r) => [r.valId, r]));
  return codes.map((code, i) => {
    const rule = ruleByCode.get(code);
    if (!rule) {
      throw new Error(
        `ValidationResultRepository: "${code}" kodu validation_rule kayıt defterinde bulunamadı. ` +
          "Beklenen değişmez: her ihlal kodu seed edilmiş registry'den gelir (bkz. Sprint 2 teslim raporu §7).",
      );
    }
    return { code, locus: loci[i] ?? "", level: rule.level, category: rule.category };
  });
}

function toDomainShape(violations: readonly ValidationViolation[], row: ValidationResultRow): ValidationRunResult {
  return {
    kind: row.overall,
    violations,
    // `validation_result` tablosunda `not_evaluated` için kolon YOKTUR
    // (Architecture §3.3) — bu bilgi kalıcı hale getirilmez, boş döner.
    notEvaluated: [],
    registryVersion: row.registryVersion,
  };
}

/**
 * `DrizzleValidationResultRepository` — `ValidationResultRepository`in
 * (Sprint 0, frozen) Drizzle/PostgreSQL gerçeklemesi. Kural ÇALIŞTIRMAZ
 * (Validation Engine'in işidir, §8); yalnızca sonucu kalıcı kılar/okur.
 */
export class DrizzleValidationResultRepository implements ValidationResultRepository {
  async findById(id: ValidationResultId, tx?: KeTransaction): Promise<ValidationRunResult | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(validationResult).where(eq(validationResult.id, id)).limit(1);
    const row = rows[0];
    if (!row) return null;
    const violations = await enrichViolations(executor, row.violatedCodes, row.loci);
    return toDomainShape(violations, row);
  }

  async findLatestForEntity(entityRef: string, tx?: KeTransaction): Promise<ValidationRunResult | null> {
    const executor = resolveExecutor(tx);
    // `entity_ref` üzerinde ayrı bir indeks Sprint 1'de tanımlı DEĞİLDİR
    // (Architecture §13.2 listesinde yok); bu sorgu tam tarama yapabilir —
    // bilinen bir performans notudur (bkz. teslim raporu §6).
    //
    // Final Audit Finding 1: sıralama `seq` (monotonik identity) üzerinden
    // yapılır — önceki `version DESC` bozuktu (leksikografik + migration 0012
    // sonrası her satırda NULL → "en son" tanımsız). `seq DESC` her zaman son
    // eklenen satırı deterministik verir (bkz. `validation.ts` seq kolonu).
    const rows = await executor
      .select()
      .from(validationResult)
      .where(eq(validationResult.entityRef, entityRef))
      .orderBy(desc(validationResult.seq))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const violations = await enrichViolations(executor, row.violatedCodes, row.loci);
    return toDomainShape(violations, row);
  }

  /** P2-L — bkz. arayüz doc'u (`findLatestForEntity` ile AYNI `seq DESC` desenine, ek bir `version` eşitlik filtresiyle). */
  async findLatestForEntityVersion(
    entityRef: string,
    version: SemanticVersion,
    tx?: KeTransaction,
  ): Promise<ValidationRunResult | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(validationResult)
      .where(and(eq(validationResult.entityRef, entityRef), eq(validationResult.version, version)))
      .orderBy(desc(validationResult.seq))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const violations = await enrichViolations(executor, row.violatedCodes, row.loci);
    return toDomainShape(violations, row);
  }

  /**
   * Eski Sprint 2 blocker'ının (persist ↔ `version NOT NULL` uyuşmazlığı)
   * KÖK NEDEN çözümü — migration 0012: ne frozen `persist(entityRef,
   * result)` imzası ne de `ValidationRunResult` içerik sürümü taşır, ve
   * TAŞIYAMAZ da — Concept/Page'in içerik sürümü kavramı hiç yoktur,
   * Block/FactNode'un `latest_published_version`ı doğrulamanın en çok
   * koştuğu draft/review fazlarında NULL'dur. Var olmayan bir değeri talep
   * eden NOT NULL kısıtı kaldırıldı; `version: null` uydurma değil, gerçeğin
   * kendisidir: "bu koşu bir içerik sürümüne BAĞLANMADI". Sözleşme ileride
   * (onaylı bir senkronizasyonla) içerik sürümü taşırsa değer buradan
   * yazılır. `not_evaluated` için kolon yoktur (Architecture §3.3) — persist
   * edilmez, okuma yolu boş döner (önceden belgeli boşluk, bkz.
   * `toDomainShape`).
   */
  async persist(entityRef: string, result: ValidationRunResult, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(validationResult).values({
      entityRef,
      version: null,
      overall: result.kind,
      violatedCodes: result.violations.map((v) => v.code),
      loci: result.violations.map((v) => v.locus),
      registryVersion: result.registryVersion,
    });
  }

  /**
   * P2-L — bkz. arayüz doc'u. `persist`in AYNI INSERT şekli, tek fark
   * `version`in `NULL` değil, zorunlu parametreden gelen TAM aday sürüm
   * olmasıdır.
   */
  async persistForVersion(
    entityRef: string,
    version: SemanticVersion,
    result: ValidationRunResult,
    tx?: KeTransaction,
  ): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(validationResult).values({
      entityRef,
      version,
      overall: result.kind,
      violatedCodes: result.violations.map((v) => v.code),
      loci: result.violations.map((v) => v.locus),
      registryVersion: result.registryVersion,
    });
  }
}
