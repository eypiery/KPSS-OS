import type { BlockId } from "@/domain/knowledge-engine/shared/ids";
import type { Block, BlockVersion } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import type { Result } from "@/domain/knowledge-engine/shared/result";

/**
 * `BlockService` — Technical Architecture §6.
 *
 * İş sorumluluğu: oluşturma (dedup kapısı sonrası), sürümleme (semver
 * karar tablosu, Content Spec §9.3), tip/plane/sahip atama; destekleyici
 * bloklar için `supports_ref` bağını zorunlu kılma (Block Types §5.13).
 */
export type CreateBlockInput = Omit<Block, "id" | "createdAt" | "updatedAt" | "latestPublishedVersion">;
export type CreateBlockVersionInput = Omit<BlockVersion, "createdAt">;

export interface BlockCreationRejected {
  readonly reason: "duplicate_prevention_check_failed" | "supports_ref_invalid";
}

export interface BlockService {
  create(input: CreateBlockInput, actingAs: Role): Promise<Result<Block, BlockCreationRejected>>;
  createVersion(id: BlockId, input: CreateBlockVersionInput, actingAs: Role): Promise<BlockVersion>;
}
