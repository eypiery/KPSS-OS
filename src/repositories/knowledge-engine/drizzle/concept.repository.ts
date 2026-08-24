import { and, asc, eq } from "drizzle-orm";
import { concept, conceptAlias, conceptLifecycleEvent, conceptRedirect } from "@/db/schema";
import { ConceptId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type {
  Concept,
  ConceptAlias,
  ConceptLifecycleEvent,
  ConceptRedirect,
} from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import type { ConceptRepository } from "../concept.repository";
import type { OwnershipTarget } from "../ownership";
import type { KeTransaction } from "../transaction";
import { resolveExecutor } from "./executor";

type ConceptRow = typeof concept.$inferSelect;
type ConceptAliasRow = typeof conceptAlias.$inferSelect;
type ConceptLifecycleEventRow = typeof conceptLifecycleEvent.$inferSelect;
type ConceptRedirectRow = typeof conceptRedirect.$inferSelect;

function toDomain(row: ConceptRow): Concept {
  return {
    id: ConceptId(row.id),
    canonicalName: row.canonicalName,
    shortDefinition: row.shortDefinition,
    subject: row.subject,
    lifecycleStatus: row.lifecycleStatus,
    unitOwnerId: UserId(row.unitOwnerId),
    domainOwnerId: UserId(row.domainOwnerId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toAliasDomain(row: ConceptAliasRow): ConceptAlias {
  return { conceptId: ConceptId(row.conceptId), alias: row.alias };
}

function toLifecycleEventDomain(row: ConceptLifecycleEventRow): ConceptLifecycleEvent {
  return {
    conceptId: ConceptId(row.conceptId),
    op: row.op,
    payload: row.payload as Readonly<Record<string, unknown>>,
    actor: UserId(row.actor),
    reason: row.reason,
    createdAt: row.createdAt,
  };
}

function toRedirectDomain(row: ConceptRedirectRow): ConceptRedirect {
  return { fromConceptId: ConceptId(row.fromConceptId), toConceptId: ConceptId(row.toConceptId) };
}

/**
 * `DrizzleConceptRepository` — `ConceptRepository`in (Sprint 0, frozen)
 * Drizzle/PostgreSQL gerçeklemesi.
 */
export class DrizzleConceptRepository implements ConceptRepository {
  async findById(id: ConceptId, tx?: KeTransaction): Promise<Concept | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(concept).where(eq(concept.id, id)).limit(1);
    return rows[0] ? toDomain(rows[0]) : null;
  }

  /**
   * `concept_canonical_name_subject_key` bileşik olduğundan (canonical_name,
   * subject) — `canonicalName` tek başına global tekil DEĞİLDİR (aynı ad
   * farklı `subject`lerde tekrar edebilir). Frozen arayüz yalnızca ada göre
   * arar; birden çok eşleşme olursa `id`ye göre deterministik olarak
   * ilk sonuç döner (belirsizlik, arayüz imzasının bir sınırıdır — bkz.
   * teslim raporu §7).
   */
  async findByCanonicalName(canonicalName: string, tx?: KeTransaction): Promise<Concept | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(concept)
      .where(eq(concept.canonicalName, canonicalName))
      .orderBy(asc(concept.id))
      .limit(1);
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async listAliases(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly ConceptAlias[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(conceptAlias).where(eq(conceptAlias.conceptId, conceptId));
    return rows.map(toAliasDomain);
  }

  async listLifecycleEvents(conceptId: ConceptId, tx?: KeTransaction): Promise<readonly ConceptLifecycleEvent[]> {
    const executor = resolveExecutor(tx);
    // `concept_lifecycle_event_concept_id_idx` (Sprint 1) tarafından desteklenir.
    const rows = await executor
      .select()
      .from(conceptLifecycleEvent)
      .where(eq(conceptLifecycleEvent.conceptId, conceptId))
      .orderBy(asc(conceptLifecycleEvent.createdAt));
    return rows.map(toLifecycleEventDomain);
  }

  async resolveRedirect(conceptId: ConceptId, tx?: KeTransaction): Promise<ConceptRedirect | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(conceptRedirect)
      .where(eq(conceptRedirect.fromConceptId, conceptId))
      .limit(1);
    return rows[0] ? toRedirectDomain(rows[0]) : null;
  }

  async insert(entity: Concept, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(concept).values({
      id: entity.id,
      unitOwnerId: entity.unitOwnerId,
      domainOwnerId: entity.domainOwnerId,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      canonicalName: entity.canonicalName,
      shortDefinition: entity.shortDefinition,
      subject: entity.subject,
      lifecycleStatus: entity.lifecycleStatus,
    });
  }

  async insertAlias(alias: ConceptAlias, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(conceptAlias).values({ conceptId: alias.conceptId, alias: alias.alias });
  }

  /** Append-only (Content Spec §7.5, §13.2) — yalnızca INSERT, güncelleme/silme yok. */
  async appendLifecycleEvent(event: ConceptLifecycleEvent, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(conceptLifecycleEvent).values({
      conceptId: event.conceptId,
      op: event.op,
      payload: event.payload,
      actor: event.actor,
      reason: event.reason,
      createdAt: event.createdAt,
    });
  }

  /** PK `from_concept_id` üzerinden upsert — Content Spec §7.5 Redirect operasyonu tekil hedefi günceller. */
  async upsertRedirect(redirect: ConceptRedirect, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor
      .insert(conceptRedirect)
      .values({ fromConceptId: redirect.fromConceptId, toConceptId: redirect.toConceptId })
      .onConflictDoUpdate({
        target: conceptRedirect.fromConceptId,
        set: { toConceptId: redirect.toConceptId },
      });
  }

  /** P2-C — koşullu rename (Content Spec §7.5, bkz. arayüz doc'u, `updateStatusIfCurrent` ile aynı desen). */
  async updateCanonicalNameIfCurrent(
    id: ConceptId,
    expectedCanonicalName: string,
    newCanonicalName: string,
    tx?: KeTransaction,
  ): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const updated = await executor
      .update(concept)
      .set({ canonicalName: newCanonicalName, updatedAt: new Date() })
      .where(and(eq(concept.id, id), eq(concept.canonicalName, expectedCanonicalName)))
      .returning({ id: concept.id });
    return updated.length > 0;
  }

  /** P2-C — koşullu durum güncellemesi (bkz. arayüz doc'u, `GovernanceRepository.updateRfcStage` ile aynı desen). */
  async updateStatusIfCurrent(
    id: ConceptId,
    expectedStatus: KeStatus,
    newStatus: KeStatus,
    tx?: KeTransaction,
  ): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const updated = await executor
      .update(concept)
      .set({ lifecycleStatus: newStatus, updatedAt: new Date() })
      .where(and(eq(concept.id, id), eq(concept.lifecycleStatus, expectedStatus)))
      .returning({ id: concept.id });
    return updated.length > 0;
  }

  /** P2-F — koşullu sahiplik devri (bkz. arayüz doc'u, `updateStatusIfCurrent` ile aynı desen). */
  async transferOwnershipIfCurrent(
    id: ConceptId,
    target: OwnershipTarget,
    expectedFromOwnerId: UserId,
    toOwnerId: UserId,
    tx?: KeTransaction,
  ): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const condition =
      target === "unit"
        ? and(eq(concept.id, id), eq(concept.unitOwnerId, expectedFromOwnerId))
        : target === "domain"
          ? and(eq(concept.id, id), eq(concept.domainOwnerId, expectedFromOwnerId))
          : and(eq(concept.id, id), eq(concept.unitOwnerId, expectedFromOwnerId), eq(concept.domainOwnerId, expectedFromOwnerId));
    const setClause =
      target === "unit"
        ? { unitOwnerId: toOwnerId, updatedAt: new Date() }
        : target === "domain"
          ? { domainOwnerId: toOwnerId, updatedAt: new Date() }
          : { unitOwnerId: toOwnerId, domainOwnerId: toOwnerId, updatedAt: new Date() };
    const updated = await executor.update(concept).set(setClause).where(condition).returning({ id: concept.id });
    return updated.length > 0;
  }
}
