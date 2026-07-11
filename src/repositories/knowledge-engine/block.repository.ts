import type { BlockId } from "@/domain/knowledge-engine/shared/ids";
import type {
  Block,
  BlockConcept,
  BlockFactRef,
  BlockLearningObjective,
  BlockVersion,
  SemanticVersion,
} from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus, KeSubject } from "@/domain/knowledge-engine/shared/enums";
import type { KeTransaction } from "./transaction";

/**
 * `BlockRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: block + sürümler + join satırlarını (LO/concept/fact ref)
 * yükle/ekle; tipe/duruma/alana göre sorgula.
 *
 * ASLA yapmaz: bloğu doğrulamak (bu domain katmanının/Validation
 * Engine'in sorumluluğudur, §8).
 */
export interface BlockRepository {
  findById(id: BlockId, tx?: KeTransaction): Promise<Block | null>;
  findByTypeAndStatus(type: string, status: KeStatus, tx?: KeTransaction): Promise<readonly Block[]>;
  findBySubjectAndStatus(subject: KeSubject, status: KeStatus, tx?: KeTransaction): Promise<readonly Block[]>;
  findVersion(id: BlockId, version: SemanticVersion, tx?: KeTransaction): Promise<BlockVersion | null>;
  listLearningObjectives(id: BlockId, tx?: KeTransaction): Promise<readonly BlockLearningObjective[]>;
  listConcepts(id: BlockId, tx?: KeTransaction): Promise<readonly BlockConcept[]>;
  listFactRefs(id: BlockId, tx?: KeTransaction): Promise<readonly BlockFactRef[]>;
  insert(block: Block, tx?: KeTransaction): Promise<void>;
  insertVersion(version: BlockVersion, tx?: KeTransaction): Promise<void>;
  linkLearningObjective(link: BlockLearningObjective, tx?: KeTransaction): Promise<void>;
  linkConcept(link: BlockConcept, tx?: KeTransaction): Promise<void>;
  linkFactRef(link: BlockFactRef, tx?: KeTransaction): Promise<void>;
}
