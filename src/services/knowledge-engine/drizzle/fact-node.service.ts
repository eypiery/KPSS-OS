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
   * her zaman ATOMIK ve zorunludur; MAJOR fan-out ise Architecture §13.3'ün
   * kendi tasarımı gereği AYRI, en-iyi-çaba (best-effort) bir adımdır
   * ("Fact Node version bump transactional; dependent enqueue chunked and
   * processed asynchronously") — bu yüzden fan-out başarısız olsa bile
   * (ör. `GraphService.factFanOut`in bilinen bloklu durumu, bkz. teslim
   * raporu §7) `createVersion` BAŞARISIZ SAYILMAZ; hata loglanır.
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
      if (bump === "major") {
        await this.enqueueMajorChangeFanOut(id, previousLatest.version, version.version);
      }
    }

    return version;
  }

  private async enqueueMajorChangeFanOut(
    factNodeId: FactNodeId,
    pinnedVersion: string,
    latestVersion: string,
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
          changeMagnitude: "major",
          ownerId: block.domainOwnerId,
          slaState: "pending",
        });
      }
    } catch (error) {
      // Architecture §13.3: fan-out ana işlemin ATOMIKLIĞINI bloklamaz.
      this.logger.error("MAJOR fact_node değişikliği fan-out başarısız — Stale Queue kuyruklanamadı", {
        factNodeId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
