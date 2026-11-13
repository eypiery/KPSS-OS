import { BlockId, ConceptId, PageId } from "@/domain/knowledge-engine/shared/ids";
import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import type { InvalidTransition, LifecycleService } from "../lifecycle.service";
import type { ConceptRepository } from "@/repositories/knowledge-engine/concept.repository";
import type { BlockRepository } from "@/repositories/knowledge-engine/block.repository";
import type { PageRepository } from "@/repositories/knowledge-engine/page.repository";
import type { Logger } from "@/lib/knowledge-engine/logger";
import { type EntityRefTable, parseEntityRef } from "./entity-ref";
import { runKeAuthoringOp } from "@/application/ke-authoring-facts";

/**
 * Content Spec §17.1 durum makinesi diyagramının birebir transkripsiyonu:
 * ```
 * DRAFT → REVIEW → APPROVED → PUBLISHED → DEPRECATED → ARCHIVED
 *    ▲      │
 *    └──────┘  (revizyon gerekirse geri döner)
 * ```
 * Yalnızca bu altı geçiş İZİN VERİLİDİR; başka hiçbir çift (atlama,
 * ileri/geri sıçrama) kabul edilmez (AP-26).
 */
const ALLOWED_TRANSITIONS: ReadonlySet<string> = new Set([
  "draft->review",
  "review->approved",
  "approved->published",
  "published->deprecated",
  "deprecated->archived",
  "review->draft",
]);

/**
 * `DrizzleLifecycleService` — `LifecycleService`in (Sprint 0, frozen)
 * gerçeklemesi.
 *
 * P2-C — geçiş GEÇERLİLİĞİ hâlâ tam olarak (saf, repository gerekmeden)
 * denetlenir; KALICILIK artık `concept`/`block`/`page` için gerçek
 * (`ConceptRepository`/`BlockRepository`/`PageRepository.
 * updateStatusIfCurrent` — koşullu, `GovernanceRepository.updateRfcStage`
 * ile aynı desen). `fact_node`/`learning_objective` KASITLI OLARAK hâlâ
 * fail-closed: her iki tablonun da şemasında bir `status`/lifecycle
 * kolonu YOK (`fact-node.ts`/`learning-objective.ts` — doğrulandı, uydurma
 * kolon İCAT EDİLMEDİ); bu, "hangi tablo" belirsizliği değil, gerçek bir
 * şema boşluğudur (Category B, bkz. P2-C teslim raporu).
 *
 * P2-J — `block`in `approved->published` geçişi artık `latest_published_
 * version` pointer'ını da AYNI atomik UPDATE'te günceller (Architecture
 * §3.4; bkz. `publishBlockOrUpdateStatus` doc'u aşağıda). `fact_node`in
 * kendi pointer'ı KASITLI OLARAK dokunulmamış bırakıldı: Content Spec
 * satır 701 bir olgunun kütüğe girişi için İNSAN ONAYI ister, ama böyle bir
 * onay adımı `fact_node_version` için hiçbir yerde kodlanmış DEĞİL (durum
 * kolonu da yok) — "hangi anın 'yayın' sayıldığı" burada GERÇEKTEN
 * tanımsız (Category D, ayrı bir Governance/Review-wiring kararı gerekir);
 * `createVersion`i sessizce "yayın" SAYMAK yeni bir anlam İCAT ETMEK
 * olurdu.
 *
 * P2-J.1 — P2-J'nin `listVersions()` SELECT'i + `publishVersionIfCurrent()`
 * UPDATE'i İKİ AYRI ifadeydi: SEÇİM ile YAZMA arasında GERÇEK, kanıtlanmış
 * bir TOCTOU penceresi vardı (`BlockService.createVersion` durum bazlı
 * KISITLANMAMIŞTIR — Content Spec §9.3 zaten yayınlanmış içeriğe yeni sürüm
 * eklenmesini normal sayar; bu pencerede eklenen bir sürüm pointer'a HİÇ
 * yansımadan KALICI olarak kaybolabilirdi, çünkü `published`dan geri dönüş
 * yoktur). `publishBlockOrUpdateStatus` artık `BlockRepository.
 * publishLatestVersionIfCurrent`i çağırır — "hangi sürüm en son" seçimi TEK
 * UPDATE ifadesinin kendi ilişkisel alt sorgusuna taşınmıştır (bkz. o
 * metodun doc'u); bu servis katmanı artık versiyon SEÇMEZ, yalnızca
 * "published"a geçişin ÖZEL işlenmesi gerektiğini bilir.
 */
export class DrizzleLifecycleService implements LifecycleService {
  constructor(
    private readonly conceptRepo: ConceptRepository,
    private readonly blockRepo: BlockRepository,
    private readonly pageRepo: PageRepository,
    private readonly logger: Logger,
  ) {}

  async transition(
    entityRef: string,
    from: KeStatus,
    to: KeStatus,
    actingAs: Role,
  ): Promise<Result<KeStatus, InvalidTransition>> {
    const key = `${from}->${to}`;
    if (!ALLOWED_TRANSITIONS.has(key)) {
      this.logger.warn("durum geçişi reddedildi: izin verilmeyen geçiş (AP-26)", { entityRef, from, to, actingAs });
      return err({ reason: "state_skip_forbidden", from, to });
    }

    const parsed = parseEntityRef(entityRef);
    // W5-D1: `lifecycle.transition` — the CAS and its fact in one transaction; `approved→published` is a PUBLISHING
    // transition (the fact carries the published body's content_hash). A lost CAS wrote nothing: no fact.
    const applied = await runKeAuthoringOp({ op: "lifecycle.transition", input: { entityRef, from, to }, actor: { role: actingAs } }, async (fact) => {
      fact.prior("status", from);
      const updated = await this.updateStatusIfCurrent(parsed.table, parsed.id, from, to);
      if (updated && (parsed.table === "concept" || parsed.table === "block" || parsed.table === "page")) {
        fact.touch(parsed.table, { id: parsed.id });
        if (to === "published") fact.publish(parsed.table, parsed.id);
      }
      return updated;
    });
    if (!applied) {
      this.logger.warn("durum geçişi reddedildi: bayat durum (eşzamanlı yazım)", {
        entityRef,
        expectedFrom: from,
        to,
        actingAs,
      });
      return err({ reason: "stale_state", expectedFrom: from, to });
    }
    this.logger.info("durum geçişi kalıcı kılındı", { entityRef, from, to, actingAs });
    return ok(to);
  }

  private async updateStatusIfCurrent(table: EntityRefTable, id: string, from: KeStatus, to: KeStatus): Promise<boolean> {
    switch (table) {
      case "concept":
        return this.conceptRepo.updateStatusIfCurrent(ConceptId(id), from, to);
      case "block":
        return this.publishBlockOrUpdateStatus(BlockId(id), from, to);
      case "page":
        return this.pageRepo.updateStatusIfCurrent(PageId(id), from, to);
      case "fact_node":
      case "learning_objective":
        throw new Error(
          `LifecycleService.transition("${table}:${id}"): IMPLEMENTATION BLOCKED — "${table}" şemasında ` +
            "bir status/lifecycle kolonu yok (bkz. P2-C teslim raporu, Category B — şema değişikliği gerekir).",
        );
    }
  }

  /**
   * P2-J — Architecture §3.4: `latest_published_version` "derived pointer...
   * updated in the same transaction as the publish" (satır 320); §669 bunu
   * "publish + `latest_published_version` pointer" olarak bounded tek-işlem
   * listesine koyar. Önceki gerçekleme YALNIZCA `status`u güncelliyordu —
   * pointer HİÇBİR ZAMAN yazılmıyordu (kalıcı olarak `null` kalıyordu,
   * hangi Block gerçekten yayınlanmış olursa olsun). Bu, `ValidationService.
   * assembleBlockSnapshot`in (bkz. `validation.service.ts`) `version`
   * alanını HER ZAMAN `null` döndürmesine yol açan GERÇEK, aktif bir
   * doğruluk hatasıydı (frozen, zaten bağlı bir tüketici — icat edilmiş bir
   * çağıran DEĞİL).
   *
   * Yalnızca `to === "published"` özel işlenir (bu, pointer'ın var olduğu
   * TEK geçiş — diğer beş geçiş `status`u değiştirir ama "yayın" ANLAMINA
   * gelmez, bu yüzden pointer'a dokunmazlar).
   *
   * P2-J.1 — "hangi sürüm en son" SEÇİMİ artık bu serviste YAPILMAZ (P2-J'de
   * burada bir `listVersions().at(-1)` SELECT'i vardı — bkz. sınıf doc'u,
   * bu GERÇEK bir TOCTOU penceresiydi, kanıtlanmış race testine bkz.
   * `lifecycle-validation.service.integration.test.ts`). Seçim artık
   * `BlockRepository.publishLatestVersionIfCurrent`in kendi ilişkisel alt
   * sorgusunda, AYNI UPDATE ifadesinin içinde yapılır — hiç `block_version`
   * yoksa alt sorgu `NULL` döner (yeni bir kural İCAT EDİLMEDİ, P2-J'nin
   * "sürümsüz yayın" davranışı KORUNUR, ayrı bir dal gerekmez).
   */
  private async publishBlockOrUpdateStatus(id: BlockId, from: KeStatus, to: KeStatus): Promise<boolean> {
    if (to === "published") {
      return this.blockRepo.publishLatestVersionIfCurrent(id, from);
    }
    return this.blockRepo.updateStatusIfCurrent(id, from, to);
  }
}
