import { randomUUID } from "node:crypto";
import { db } from "@/db/client";
import { ConceptId, type UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import type {
  ConceptLifecycleService,
  ConceptService,
  CreateConceptInput,
} from "../concept.service";
import type { ConceptRepository } from "@/repositories/knowledge-engine/concept.repository";
import type { Logger } from "@/lib/knowledge-engine/logger";

/**
 * `DrizzleConceptService` — `ConceptService`in (Sprint 0, frozen)
 * gerçeklemesi.
 */
export class DrizzleConceptService implements ConceptService {
  constructor(
    private readonly conceptRepo: ConceptRepository,
    private readonly logger: Logger,
  ) {}

  async create(input: CreateConceptInput, actingAs: Role): Promise<Concept> {
    const now = new Date();
    const entity: Concept = { ...input, id: ConceptId(randomUUID()), lifecycleStatus: "draft", createdAt: now, updatedAt: now };
    await this.conceptRepo.insert(entity);
    this.logger.info("concept oluşturuldu", { conceptId: entity.id, actingAs });
    return entity;
  }

  async addAlias(conceptId: ConceptId, alias: string, actingAs: Role): Promise<void> {
    await this.conceptRepo.insertAlias({ conceptId, alias });
    this.logger.info("concept alias eklendi", { conceptId, alias, actingAs });
  }
}

/**
 * `DrizzleConceptLifecycleService` — `ConceptLifecycleService`in (Sprint 0,
 * frozen) gerçeklemesi.
 *
 * IMPLEMENTATION BLOCKED (kök neden, teslim raporu §7'de detaylandırılmıştır):
 * `ConceptRepository` (Sprint 0/2, bu sprintte frozen) `concept.canonical_name`
 * veya `concept.lifecycle_status` alanlarını GÜNCELLEYEN hiçbir metot
 * sunmuyor — yalnızca `insert`/`insertAlias`/`appendLifecycleEvent`/
 * `upsertRedirect` var. Bu yüzden `rename`, `merge` ve `deprecate` (hepsi
 * bir UPDATE gerektirir) çağrıldıklarında açık bir hata fırlatır; hiçbir
 * yarım/yanıltıcı yan etki (ör. gerçekleşmemiş bir işlem için lifecycle
 * event yazmak) ÜRETMEZLER. `redirect` (yalnızca `concept_redirect` upsert'i
 * gerektirir) ve `split` (yalnızca append-only event gerektirir, statü
 * değişimi Content Spec §7.5'te "edilebilir" — opsiyonel) TAM olarak
 * implement edilmiştir.
 */
export class DrizzleConceptLifecycleService implements ConceptLifecycleService {
  constructor(
    private readonly conceptRepo: ConceptRepository,
    private readonly logger: Logger,
  ) {}

  async rename(conceptId: ConceptId): Promise<Concept> {
    throw new Error(
      `ConceptLifecycleService.rename(${conceptId}): IMPLEMENTATION BLOCKED — ConceptRepository ` +
        "canonical_name güncelleyen bir metot sunmuyor (Sprint 0/2 frozen). Düzeltme: repository " +
        "arayüzüne bir update metodu eklemek (onay bekliyor, bkz. Sprint 3 teslim raporu §7).",
    );
  }

  async merge(losingConceptId: ConceptId): Promise<void> {
    throw new Error(
      `ConceptLifecycleService.merge(${losingConceptId}): IMPLEMENTATION BLOCKED — kaybeden concept'i ` +
        "deprecated işaretlemek ve bağlı referansları taşımak için ConceptRepository'de UPDATE metodu yok " +
        "(bkz. Sprint 3 teslim raporu §7).",
    );
  }

  /**
   * Content Spec §7.5 Split: statü değişimi opsiyoneldir ("deprecated
   * edilebilir VEYA dar anlamıyla korunur"); referans yeniden ataması
   * ZATEN insan kararına bırakılmıştır (otomatik atama YASAK). Bu yüzden
   * bu operasyon yalnızca append-only bir lifecycle event ile tam olarak
   * temsil edilebilir — UPDATE gerektirmez.
   */
  async split(conceptId: ConceptId, actor: UserId, reason: string): Promise<{ readonly originalConceptId: ConceptId }> {
    await this.conceptRepo.appendLifecycleEvent({
      conceptId,
      op: "split",
      payload: {},
      actor,
      reason,
      createdAt: new Date(),
    });
    this.logger.info("concept split olayı kaydedildi", { conceptId, actor });
    return { originalConceptId: conceptId };
  }

  async deprecate(conceptId: ConceptId): Promise<void> {
    throw new Error(
      `ConceptLifecycleService.deprecate(${conceptId}): IMPLEMENTATION BLOCKED — ConceptRepository ` +
        "lifecycle_status güncelleyen bir metot sunmuyor (bkz. Sprint 3 teslim raporu §7).",
    );
  }

  /**
   * Full Red Team Finding 4: `upsertRedirect` + `appendLifecycleEvent` iki
   * AYRI yazımdır (redirect kaydı + onun denetim izi); önceden transaction
   * olmadan art arda çağrılıyordu — ikisi arasında bir hata/kesinti,
   * denetim izi OLMADAN kalıcı bir redirect bırakabilirdi. `ConceptRepository`
   * (frozen, Sprint 0/2) her iki metot için de `tx?: KeTransaction` zaten
   * kabul ediyor ve `resolveExecutor` bunu zaten doğru çözümlüyor (bkz.
   * `transaction.service.integration.test.ts`) — burada değişen yalnızca bu
   * ZATEN VAR OLAN tutamacın kullanılmasıdır; ne yeni mimari ne frozen
   * arayüz değişikliği (public imza `Promise<void>` aynı kalır).
   */
  async redirect(fromConceptId: ConceptId, toConceptId: ConceptId, actor: UserId, reason: string): Promise<void> {
    await db.transaction(async (tx) => {
      await this.conceptRepo.upsertRedirect({ fromConceptId, toConceptId }, tx);
      await this.conceptRepo.appendLifecycleEvent(
        {
          conceptId: fromConceptId,
          op: "redirect",
          payload: { toConceptId },
          actor,
          reason,
          createdAt: new Date(),
        },
        tx,
      );
    });
    this.logger.info("concept redirect uygulandı", { fromConceptId, toConceptId, actor });
  }
}
