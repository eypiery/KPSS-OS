import type { PageId } from "@/domain/knowledge-engine/shared/ids";
import type { Page, PageBlock, PageLearningObjective } from "@/domain/knowledge-engine/shared/entities";
import type { KeTransaction } from "./transaction";

/**
 * `PageRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: page + sıralı kompozisyonu yükle/ekle.
 *
 * ASLA yapmaz: pedagojik kompozisyon kararı vermek — bu `PageService`'in
 * sorumluluğudur (§6, Content Spec §10).
 */
export interface PageRepository {
  findById(id: PageId, tx?: KeTransaction): Promise<Page | null>;
  listBlocks(id: PageId, tx?: KeTransaction): Promise<readonly PageBlock[]>;
  listLearningObjectives(id: PageId, tx?: KeTransaction): Promise<readonly PageLearningObjective[]>;
  insert(page: Page, tx?: KeTransaction): Promise<void>;
  appendBlock(pageBlock: PageBlock, tx?: KeTransaction): Promise<void>;
  linkLearningObjective(link: PageLearningObjective, tx?: KeTransaction): Promise<void>;
}
