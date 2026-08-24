import type { ValidationResultId } from "@/domain/knowledge-engine/shared/ids";
import type { ValidationRunResult } from "@/domain/knowledge-engine/shared/validation-report";
import type { SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import type { KeTransaction } from "./transaction";

/**
 * `ValidationResultRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: sonuçları kalıcı hale getir/oku; registry sürüm damgalama
 * (Validation §11, §16.3).
 *
 * ASLA yapmaz: kural çalıştırmak — bu Validation Engine'in (§8)
 * sorumluluğudur.
 */
export interface ValidationResultRepository {
  findById(id: ValidationResultId, tx?: KeTransaction): Promise<ValidationRunResult | null>;
  findLatestForEntity(entityRef: string, tx?: KeTransaction): Promise<ValidationRunResult | null>;
  /**
   * P2-L — `entity_ref` TEK BAŞINA "en son" kanıtı belirsizleştirir: aynı
   * varlık için hem sürüm-bağımsız (`persist`, `version=NULL`) hem
   * sürüm-etiketli (`persistForVersion`) satırlar biriktikçe, `findLatestForEntity`
   * (yalnızca `seq DESC`) HANGİ sürüme ait olduğunu ayırt EDEMEZ. Bu metot
   * `entity_ref` + TAM sürüm eşleşmesiyle filtreler — sürüm-etiketli kanıtı
   * gerçekten SORGULANABİLİR kılan minimal okuma yoludur (yazmak yetmez).
   */
  findLatestForEntityVersion(entityRef: string, version: SemanticVersion, tx?: KeTransaction): Promise<ValidationRunResult | null>;
  persist(entityRef: string, result: ValidationRunResult, tx?: KeTransaction): Promise<void>;
  /**
   * P2-L — `persist`in AYNI şekli, tek fark: `version` kolonuna `NULL`
   * DEĞİL, TAM olarak talep edilen aday sürümü yazar. Ayrı, adı farklı bir
   * metottur (opsiyonel bir parametre DEĞİL) — bu yüzden mevcut `persist`
   * çağıranları hiçbir şekilde etkilenmez/değişmez, ve bu yeni yol asla
   * sessizce `NULL` yazamaz (parametre zorunludur).
   */
  persistForVersion(entityRef: string, version: SemanticVersion, result: ValidationRunResult, tx?: KeTransaction): Promise<void>;
}
