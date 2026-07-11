import type { BlockId, PageId } from "@/domain/knowledge-engine/shared/ids";
import type { Page, SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import type { ResolutionMode } from "@/domain/knowledge-engine/shared/enums";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import type { Result } from "@/domain/knowledge-engine/shared/result";

/**
 * `PageService` — Technical Architecture §6.
 *
 * İş sorumluluğu: sıralı blok kompozisyonu; `contradicts` ilişkili
 * blokların birlikte yayınlanmasını reddetme (`M-03`); yalnızca
 * published/approved bloklara referans (Content Spec §10.3).
 */
export type CreatePageInput = Omit<Page, "id" | "createdAt" | "updatedAt" | "status">;

export interface PageCompositionRejected {
  readonly reason: "contradicts_conflict" | "block_not_publishable";
}

export interface PageService {
  compose(input: CreatePageInput, actingAs: Role): Promise<Page>;
  appendBlock(
    pageId: PageId,
    blockId: BlockId,
    blockVersion: SemanticVersion,
    position: number,
    resolutionMode: ResolutionMode,
    actingAs: Role,
  ): Promise<Result<void, PageCompositionRejected>>;
}
