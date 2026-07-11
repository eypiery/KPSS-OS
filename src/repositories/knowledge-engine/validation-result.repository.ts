import type { ValidationResultId } from "@/domain/knowledge-engine/shared/ids";
import type { ValidationRunResult } from "@/domain/knowledge-engine/shared/validation-report";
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
  persist(entityRef: string, result: ValidationRunResult, tx?: KeTransaction): Promise<void>;
}
