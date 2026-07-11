import type { StaleDependencyQueueId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { StaleDependencyQueueEntry } from "@/domain/knowledge-engine/shared/entities";
import type { KeTransaction } from "./transaction";

/**
 * `StaleQueueRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: kuyruğa ekle/çıkar, büyüklüğe/sahibe göre listele
 * (Content Spec §9.5).
 *
 * ASLA yapmaz: SLA politikası belirlemek — bu bir Governance konfigürasyon
 * kararıdır (Architecture §13.6).
 */
export interface StaleQueueRepository {
  findById(id: StaleDependencyQueueId, tx?: KeTransaction): Promise<StaleDependencyQueueEntry | null>;
  listByOwner(ownerId: UserId, tx?: KeTransaction): Promise<readonly StaleDependencyQueueEntry[]>;
  listByMagnitude(
    magnitude: StaleDependencyQueueEntry["changeMagnitude"],
    tx?: KeTransaction,
  ): Promise<readonly StaleDependencyQueueEntry[]>;
  enqueue(entry: StaleDependencyQueueEntry, tx?: KeTransaction): Promise<void>;
  dequeue(id: StaleDependencyQueueId, tx?: KeTransaction): Promise<void>;
}
