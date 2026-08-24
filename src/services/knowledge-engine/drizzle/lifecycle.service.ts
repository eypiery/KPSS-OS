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
    const applied = await this.updateStatusIfCurrent(parsed.table, parsed.id, from, to);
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
   * gelmez, bu yüzden pointer'a dokunmazlar). Yayınlanacak sürüm, Block'un
   * O ANKİ en son (`createdAt` en büyük) `block_version` satırıdır —
   * `transition`in imzası bir sürüm parametresi ALMAZ (frozen port), bu
   * yüzden "hangi sürüm" çıkarımı `FactNodeService.createVersion`in ZATEN
   * kullandığı AYNI `listVersions().at(-1)` konvansiyonuyla yapılır.
   *
   * Hiç `block_version` yoksa (boş bir Block yayınlanırsa) pointer `null`
   * KALIR — bu davranışı bir hata haline getirip geçişi REDDETMEK, hiçbir
   * frozen belgenin tanımlamadığı YENİ bir iş kuralı İCAT ETMEK olurdu
   * (Section 13 ihlali); bu yüzden geçiş normal şekilde devam eder ve
   * düz `updateStatusIfCurrent`e düşer.
   *
   * Atomiklik: `publishVersionIfCurrent` `status` VE `latest_published_
   * version`i AYNI tek satırlı UPDATE'te, AYNI CAS koşuluyla (`WHERE id=...
   * AND status=expectedStatus`) yazar — ayrı bir `db.transaction`
   * sarmalayıcısı gerekmez, tek atomik ifade zaten "aynı işlem" gereğini
   * karşılar (`updateStatusIfCurrent`in kendisiyle AYNI CAS deseni).
   */
  private async publishBlockOrUpdateStatus(id: BlockId, from: KeStatus, to: KeStatus): Promise<boolean> {
    if (to === "published") {
      const versions = await this.blockRepo.listVersions(id);
      const latest = versions.at(-1);
      if (latest) {
        return this.blockRepo.publishVersionIfCurrent(id, from, latest.version);
      }
    }
    return this.blockRepo.updateStatusIfCurrent(id, from, to);
  }
}
