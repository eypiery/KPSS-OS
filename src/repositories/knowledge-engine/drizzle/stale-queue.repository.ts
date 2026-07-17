import { eq } from "drizzle-orm";
import { staleDependencyQueue } from "@/db/schema";
import { StaleDependencyQueueId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { StaleDependencyQueueEntry } from "@/domain/knowledge-engine/shared/entities";
import type { StaleQueueRepository } from "../stale-queue.repository";
import type { KeTransaction } from "../transaction";
import { resolveExecutor } from "./executor";

type StaleQueueRow = typeof staleDependencyQueue.$inferSelect;

function toDomain(row: StaleQueueRow): StaleDependencyQueueEntry {
  return {
    id: StaleDependencyQueueId(row.id),
    refSource: row.refSource,
    target: row.target,
    pinnedVersion: row.pinnedVersion,
    latestVersion: row.latestVersion,
    changeMagnitude: row.changeMagnitude,
    ownerId: UserId(row.ownerId),
    slaState: row.slaState,
  };
}

/**
 * `DrizzleStaleQueueRepository` — `StaleQueueRepository`in (Sprint 0, frozen)
 * Drizzle/PostgreSQL gerçeklemesi. SLA politikası belirlemez (Governance
 * konfigürasyon kararıdır, Architecture §13.6).
 */
export class DrizzleStaleQueueRepository implements StaleQueueRepository {
  async findById(id: StaleDependencyQueueId, tx?: KeTransaction): Promise<StaleDependencyQueueEntry | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(staleDependencyQueue).where(eq(staleDependencyQueue.id, id)).limit(1);
    return rows[0] ? toDomain(rows[0]) : null;
  }

  /**
   * `stale_dependency_queue_magnitude_owner_idx` bileşik indeksi (magnitude,
   * owner) yalnızca `magnitude` öncelikli sorgularda tam kullanılır; salt
   * `owner_id` filtresi bu indeksin önde gelen kolonunu atlar (indeks
   * hâlâ bir bitmap/partial tarama için kullanılabilir ama garanti değildir).
   * Bu sprintte yeni indeks/migration YASAK olduğundan (madde: DB şeması
   * değiştirme) bu, bilinen bir performans notu olarak bırakılmıştır
   * (bkz. teslim raporu §6).
   */
  async listByOwner(ownerId: UserId, tx?: KeTransaction): Promise<readonly StaleDependencyQueueEntry[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(staleDependencyQueue).where(eq(staleDependencyQueue.ownerId, ownerId));
    return rows.map(toDomain);
  }

  /** Bileşik indeksin önde gelen kolonu (`change_magnitude`) üzerinden desteklenir. */
  async listByMagnitude(
    magnitude: StaleDependencyQueueEntry["changeMagnitude"],
    tx?: KeTransaction,
  ): Promise<readonly StaleDependencyQueueEntry[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(staleDependencyQueue)
      .where(eq(staleDependencyQueue.changeMagnitude, magnitude));
    return rows.map(toDomain);
  }

  async enqueue(entry: StaleDependencyQueueEntry, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(staleDependencyQueue).values({
      id: entry.id,
      refSource: entry.refSource,
      target: entry.target,
      pinnedVersion: entry.pinnedVersion,
      latestVersion: entry.latestVersion,
      changeMagnitude: entry.changeMagnitude,
      ownerId: entry.ownerId,
      slaState: entry.slaState,
    });
  }

  /** `stale_dependency_queue` operasyonel veridir, sahiplenilen içerik DEĞİLDİR — gerçek DELETE burada AP-29 ihlali oluşturmaz. */
  async dequeue(id: StaleDependencyQueueId, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.delete(staleDependencyQueue).where(eq(staleDependencyQueue.id, id));
  }
}
