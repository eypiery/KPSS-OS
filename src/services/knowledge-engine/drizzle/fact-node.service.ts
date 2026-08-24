import { randomUUID } from "node:crypto";
import { FactNodeId, StaleDependencyQueueId } from "@/domain/knowledge-engine/shared/ids";
import type { FactNode, FactNodeVersion } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import type {
  CreateFactNodeInput,
  CreateFactNodeVersionInput,
  FactNodeCreationRejected,
  FactNodeService,
} from "../fact-node.service";
import type { FactNodeRepository } from "@/repositories/knowledge-engine/fact-node.repository";
import type { BlockRepository } from "@/repositories/knowledge-engine/block.repository";
import type { StaleQueueRepository } from "@/repositories/knowledge-engine/stale-queue.repository";
import type { GraphService } from "../graph.service";
import type { DuplicateChecker } from "./duplicate-checker";
import type { Logger } from "@/lib/knowledge-engine/logger";
import { formatEntityRef } from "./entity-ref";
import { classifyVersionBump } from "./semver";

/**
 * `DrizzleFactNodeService` — `FactNodeService`in (Sprint 0, frozen)
 * gerçeklemesi. Yalnızca repository/servis orkestrasyonu yapar; SQL/Drizzle
 * yazmaz (Sprint 3 kuralı).
 */
export class DrizzleFactNodeService implements FactNodeService {
  constructor(
    private readonly factNodeRepo: FactNodeRepository,
    private readonly blockRepo: BlockRepository,
    private readonly staleQueueRepo: StaleQueueRepository,
    private readonly graphService: GraphService,
    private readonly duplicateChecker: DuplicateChecker,
    private readonly logger: Logger,
  ) {}

  async create(input: CreateFactNodeInput, actingAs: Role): Promise<Result<FactNode, FactNodeCreationRejected>> {
    const outcome = await this.duplicateChecker.check({ kind: "fact_node", conceptId: input.conceptId });
    if (outcome !== "none") {
      this.logger.warn("fact_node oluşturma reddedildi: duplicate prevention check", { outcome, actingAs });
      return err({ reason: "duplicate_prevention_check_failed" });
    }

    const now = new Date();
    const entity: FactNode = {
      ...input,
      id: FactNodeId(randomUUID()),
      latestPublishedVersion: null,
      createdAt: now,
      updatedAt: now,
    };
    await this.factNodeRepo.insert(entity);
    this.logger.info("fact_node oluşturuldu", { factNodeId: entity.id, actingAs });
    return ok(entity);
  }

  /**
   * Content Spec §9.3/§9.5, §19.6. Sürüm INSERT'i (immutable, append-only)
   * her zaman ATOMIK ve zorunludur; kuyruğa alma ise Architecture §13.3'ün
   * kendi tasarımı gereği AYRI, en-iyi-çaba (best-effort) bir adımdır
   * ("Fact Node version bump transactional; dependent enqueue chunked and
   * processed asynchronously") — bu yüzden kuyruklama başarısız olsa bile
   * `createVersion` BAŞARISIZ SAYILMAZ; hata loglanır.
   *
   * P2-I — MAJOR VE MINOR ikisi de kuyruklanır: §9.5'in kendi kararı
   * "hedefinin daha yeni bir published sürümü bulunan TÜM PINNED
   * referansların... iş kuyruğudur" der (büyüklükten BAĞIMSIZ kapsam);
   * yalnızca ÇÖZÜMLEME POLİTİKASI (§9.5 karar tablosu) büyüklüğe göre
   * değişir — MAJOR "zorunlu inceleme" (SLA'ya tabi, `slaState: "pending"`),
   * MINOR "önerilen adopsiyon" (SLA DIŞI, `slaState: "recommended"`). Eskiden
   * yalnızca MAJOR kuyruklanıyordu — `change_magnitude` enum'unun zaten
   * desteklediği "minor" değeri hiçbir zaman GERÇEKTE yazılmıyordu (ölü kod
   * yolu). PATCH kuyruklanmaz: §9.5 "Otomatik adopte edilebilir... Onay
   * gerektirmez" der — onay GEREKTİRMEYEN bir "iş kuyruğu" satırı yaratmak
   * çelişkili olurdu; PATCH için gereken "log tutulur" zaten yukarıdaki
   * genel `info` log satırıyla karşılanır (yeni bir kayıt İCAT EDİLMEDİ).
   *
   * SLA sayısal eşiği (kaç gün/saat) KASITLI OLARAK burada YOKTUR — Content
   * Spec §9.5 "SLA değerleri Governance Board tarafından belirlenir... bu
   * belgede sabit sayı olarak dondurulmaz" der (Architecture §13.6'nın
   * "Deferred numeric thresholds" tablosu bunu AÇIKÇA doğrular). Bu servis
   * yalnızca `slaState`in NİTEL (pending/recommended) değerini yazar; "kaç
   * gün gecikti" sorusu bu sprintin kapsamı DIŞINDADIR.
   */
  async createVersion(
    id: FactNodeId,
    input: CreateFactNodeVersionInput,
    actingAs: Role,
  ): Promise<FactNodeVersion> {
    const previousVersions = await this.factNodeRepo.listVersions(id);
    const previousLatest = previousVersions.at(-1);

    const version: FactNodeVersion = { ...input, factNodeId: id, createdAt: new Date() };
    await this.factNodeRepo.insertVersion(version);
    this.logger.info("fact_node_version oluşturuldu", { factNodeId: id, version: version.version, actingAs });

    if (previousLatest) {
      const bump = classifyVersionBump(previousLatest.version, version.version);
      if (bump === "major" || bump === "minor") {
        await this.enqueueChangeFanOut(id, previousLatest.version, version.version, bump);
      }
    }

    return version;
  }

  private async enqueueChangeFanOut(
    factNodeId: FactNodeId,
    pinnedVersion: string,
    latestVersion: string,
    magnitude: "major" | "minor",
  ): Promise<void> {
    try {
      const dependentBlockIds = await this.graphService.factFanOut(factNodeId);
      for (const blockId of dependentBlockIds) {
        const block = await this.blockRepo.findById(blockId);
        if (!block) continue;
        await this.staleQueueRepo.enqueue({
          id: StaleDependencyQueueId(randomUUID()),
          refSource: formatEntityRef("fact_node", factNodeId),
          target: formatEntityRef("block", blockId),
          pinnedVersion,
          latestVersion,
          changeMagnitude: magnitude,
          ownerId: block.domainOwnerId,
          slaState: magnitude === "major" ? "pending" : "recommended",
        });
      }
    } catch (error) {
      // Architecture §13.3: fan-out ana işlemin ATOMIKLIĞINI bloklamaz.
      this.logger.error(`${magnitude} fact_node değişikliği fan-out başarısız — Stale Queue kuyruklanamadı`, {
        factNodeId,
        magnitude,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
