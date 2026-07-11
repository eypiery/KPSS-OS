import type { FactNodeId } from "@/domain/knowledge-engine/shared/ids";
import type { FactNode, FactNodeVersion } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import type { Result } from "@/domain/knowledge-engine/shared/result";

/**
 * `FactNodeService` — Technical Architecture §6.
 *
 * İş sorumluluğu: Duplicate Prevention Check sonrası fact node
 * oluşturma/sürümleme; sahip + oynaklık katmanı atama; MAJOR değişiklikte
 * bağımlıları Stale Queue'ya kuyruklama ve zorunlu incelemeye eskalasyon
 * (Content Spec §9.5, §19.5, §19.6).
 *
 * `actingAs: Role` parametresi, bir kimliğin hangi rolle hareket ettiğini
 * açıkça taşır. Bir `UserId`'den somut rolün *otomatik* çözümlenmesi
 * IMPLEMENTATION BLOCKED'dır (B-1, Technical Architecture) — bu arayüz
 * o çözümlemeyi varsaymaz, rolü çağıran taraftan açıkça alır.
 */

export type CreateFactNodeInput = Omit<FactNode, "id" | "createdAt" | "updatedAt" | "latestPublishedVersion">;
export type CreateFactNodeVersionInput = Omit<FactNodeVersion, "createdAt">;

/** Content Spec §17.6 / M-10: oluşturma, Duplicate Prevention Check'ten geçmeden yapılamaz */
export interface FactNodeCreationRejected {
  readonly reason: "duplicate_prevention_check_failed";
}

export interface FactNodeService {
  create(input: CreateFactNodeInput, actingAs: Role): Promise<Result<FactNode, FactNodeCreationRejected>>;
  /**
   * Content Spec §9.3 semver karar tablosuna göre sürüm atar. MAJOR
   * değişiklikte bağımlı Block'lar Stale Queue'ya kuyruklanır ve
   * "doğrulanmamış" işaretiyle zorunlu incelemeye eskale edilir
   * (§9.5, §19.6) — kuyruklama chunked/async yürütülür (Architecture §13.3).
   */
  createVersion(id: FactNodeId, input: CreateFactNodeVersionInput, actingAs: Role): Promise<FactNodeVersion>;
}
