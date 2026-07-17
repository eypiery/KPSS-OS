import { and, asc, eq } from "drizzle-orm";
import { factNode, factNodeVersion } from "@/db/schema";
import { ConceptId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { FactNode, FactNodeVersion, SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import type { FactNodeRepository } from "../fact-node.repository";
import type { KeTransaction } from "../transaction";
import { resolveExecutor } from "./executor";

type FactNodeRow = typeof factNode.$inferSelect;
type FactNodeVersionRow = typeof factNodeVersion.$inferSelect;

function toDomain(row: FactNodeRow): FactNode {
  return {
    id: FactNodeId(row.id),
    conceptId: ConceptId(row.conceptId),
    volatilityTier: row.volatilityTier,
    latestPublishedVersion: row.latestPublishedVersion,
    unitOwnerId: UserId(row.unitOwnerId),
    domainOwnerId: UserId(row.domainOwnerId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toVersionDomain(row: FactNodeVersionRow): FactNodeVersion {
  return {
    factNodeId: FactNodeId(row.factNodeId),
    version: row.version,
    canonicalValue: row.canonicalValue,
    createdAt: row.createdAt,
  };
}

/**
 * `DrizzleFactNodeRepository` — `FactNodeRepository`in (Sprint 0, frozen)
 * Drizzle/PostgreSQL gerçeklemesi. Yalnızca persistence; kural/yetki/AI/
 * review/governance mantığı YOKTUR (Architecture §5).
 */
export class DrizzleFactNodeRepository implements FactNodeRepository {
  async findById(id: FactNodeId, tx?: KeTransaction): Promise<FactNode | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(factNode).where(eq(factNode.id, id)).limit(1);
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async findByConceptId(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly FactNode[]> {
    const executor = resolveExecutor(tx);
    // `fact_node_concept_id_idx` (Sprint 1) tarafından desteklenir.
    const rows = await executor.select().from(factNode).where(eq(factNode.conceptId, conceptId));
    return rows.map(toDomain);
  }

  async findVersion(id: FactNodeId, version: SemanticVersion, tx?: KeTransaction): Promise<FactNodeVersion | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(factNodeVersion)
      .where(and(eq(factNodeVersion.factNodeId, id), eq(factNodeVersion.version, version)))
      .limit(1);
    return rows[0] ? toVersionDomain(rows[0]) : null;
  }

  async listVersions(id: FactNodeId, tx?: KeTransaction): Promise<readonly FactNodeVersion[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(factNodeVersion)
      .where(eq(factNodeVersion.factNodeId, id))
      .orderBy(asc(factNodeVersion.createdAt));
    return rows.map(toVersionDomain);
  }

  /**
   * IMPLEMENTATION BLOCKED (bu sprintte keşfedilen Sprint 0 arayüz kusuru,
   * teslim raporu §7'de raporlandı — Sprint 0 bu sprintte FROZEN olduğundan
   * imza değiştirilemedi): `FactNodeRepository.dependentsOf` dönüş tipi
   * `readonly FactNodeId[]` olarak tanımlı. Ancak yöntemin kendi belgesi ve
   * Architecture §13.2/§19.6 fan-out'un `block_fact_ref(fact_node_id)`
   * üzerinden BU OLGUYA REFERANS VEREN BLOK'ları (BlockId) döndürmesi
   * gerektiğini söylüyor — Fact Node'lar birbirine block_fact_ref ile asla
   * bağlanmaz. İmzayı sağlamak için hatalı veri (Block UUID'lerini
   * FactNodeId gibi etiketlemek) üretmek yerine, bu metod açık bir hata
   * fırlatır. Doğru düzeltme: arayüzü `Promise<readonly BlockId[]>` olarak
   * güncellemek (bir sonraki onaylanan senkronizasyonda).
   */
  async dependentsOf(id: FactNodeId): Promise<readonly FactNodeId[]> {
    throw new Error(
      `FactNodeRepository.dependentsOf(${id}): IMPLEMENTATION BLOCKED — arayüz dönüş tipi ` +
        `(FactNodeId[]) fan-out semantiğiyle (block_fact_ref üzerinden BlockId[]) çelişiyor. ` +
        "Sprint 0 arayüzü bu sprintte FROZEN; düzeltme onayı bekleniyor (bkz. Sprint 2 teslim raporu §7).",
    );
  }

  async insert(entity: FactNode, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(factNode).values({
      id: entity.id,
      unitOwnerId: entity.unitOwnerId,
      domainOwnerId: entity.domainOwnerId,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      conceptId: entity.conceptId,
      volatilityTier: entity.volatilityTier,
      latestPublishedVersion: entity.latestPublishedVersion,
    });
  }

  /** Immutable — `fact_node_version` satırları asla güncellenmez/silinmez (Content Spec §9.3, §19.2); yalnızca INSERT. */
  async insertVersion(version: FactNodeVersion, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(factNodeVersion).values({
      factNodeId: version.factNodeId,
      version: version.version,
      canonicalValue: version.canonicalValue,
      createdAt: version.createdAt,
    });
  }
}
