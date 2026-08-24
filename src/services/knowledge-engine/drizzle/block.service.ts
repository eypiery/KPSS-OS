import { randomUUID } from "node:crypto";
import { BlockId } from "@/domain/knowledge-engine/shared/ids";
import type { Block, BlockVersion } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import type {
  BlockCreationRejected,
  BlockService,
  CreateBlockInput,
  CreateBlockVersionInput,
} from "../block.service";
import type { BlockRepository } from "@/repositories/knowledge-engine/block.repository";
import type { DuplicateChecker } from "./duplicate-checker";
import type { Logger } from "@/lib/knowledge-engine/logger";

/** Block Types §5.13 SUP-02: hedef mevcut değil / `draft` → dangling referans YASAK. */
const SUPPORTS_REF_VALID_STATUSES = new Set(["approved", "published"]);

/**
 * `DrizzleBlockService` — `BlockService`in (Sprint 0, frozen) gerçeklemesi.
 */
export class DrizzleBlockService implements BlockService {
  constructor(
    private readonly blockRepo: BlockRepository,
    private readonly duplicateChecker: DuplicateChecker,
    private readonly logger: Logger,
  ) {}

  async create(input: CreateBlockInput, actingAs: Role): Promise<Result<Block, BlockCreationRejected>> {
    if (input.supportsRef !== null) {
      const target = await this.blockRepo.findById(input.supportsRef);
      if (!target || !SUPPORTS_REF_VALID_STATUSES.has(target.status)) {
        this.logger.warn("block oluşturma reddedildi: supports_ref geçersiz (SUP-02)", {
          supportsRef: input.supportsRef,
          actingAs,
        });
        return err({ reason: "supports_ref_invalid" });
      }
    }

    const outcome = await this.duplicateChecker.check({ kind: "block", type: input.type });
    if (outcome !== "none") {
      this.logger.warn("block oluşturma reddedildi: duplicate prevention check", { outcome, actingAs });
      return err({ reason: "duplicate_prevention_check_failed" });
    }

    const now = new Date();
    const entity: Block = { ...input, id: BlockId(randomUUID()), latestPublishedVersion: null, createdAt: now, updatedAt: now };
    await this.blockRepo.insert(entity);
    this.logger.info("block oluşturuldu", { blockId: entity.id, type: entity.type, actingAs });
    return ok(entity);
  }

  /**
   * Immutable — `block_version` append-only (Content Spec §9.3, §19.2).
   *
   * P2-D.1 — `createdBy` çalışma-zamanı koruması: `CreateBlockVersionInput`
   * tipi zaten `createdBy: UserId`i (non-null) zorunlu kılar, ama TS tipleri
   * yalnızca DERLEME zamanında iş görür — bu servis metodu doğrudan
   * (niteliksiz/JS, ya da `as never` ile tip zorlanmış bir) çağıran
   * tarafından da çağrılabilir. Fail-closed: `createdBy` boş/null/undefined
   * ise İSTİSNA fırlatılır, asla sessizce null yazarla kalıcı kılınmaz.
   */
  async createVersion(id: BlockId, input: CreateBlockVersionInput, actingAs: Role): Promise<BlockVersion> {
    if (!input.createdBy) {
      throw new Error(
        `DrizzleBlockService.createVersion(${id}): createdBy zorunlu — yeni bir block_version ASLA ` +
          "yazarsız oluşturulamaz (P2-D.1 çalışma-zamanı koruması, Content Spec §17.3).",
      );
    }
    const version: BlockVersion = { ...input, blockId: id, createdAt: new Date() };
    await this.blockRepo.insertVersion(version);
    this.logger.info("block_version oluşturuldu", { blockId: id, version: version.version, actingAs });
    return version;
  }
}
