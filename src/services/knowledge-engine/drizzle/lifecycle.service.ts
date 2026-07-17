import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { err, type Result } from "@/domain/knowledge-engine/shared/result";
import type { InvalidTransition, LifecycleService } from "../lifecycle.service";
import type { Logger } from "@/lib/knowledge-engine/logger";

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
 * IMPLEMENTATION BLOCKED (kök neden, teslim raporu §7): geçiş
 * GEÇERLİLİĞİ tam olarak denetlenir (saf, repository gerekmez), ancak
 * yeni durumun KALICI hale getirilmesi hiçbir frozen repository'de
 * bulunmayan bir UPDATE metodu gerektirir (`ConceptRepository`,
 * `FactNodeRepository`, `BlockRepository`, `PageRepository` — hepsi
 * yalnızca `insert`/`find`/`list` sunar, `status` güncelleyen hiçbir
 * metot yok). Geçiş geçerliyse ama kalıcı kılınamıyorsa açık bir hata
 * fırlatılır — asla "başarılı" gibi sessizce dönülmez.
 */
export class DrizzleLifecycleService implements LifecycleService {
  constructor(private readonly logger: Logger) {}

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

    throw new Error(
      `LifecycleService.transition("${entityRef}", ${from} -> ${to}): IMPLEMENTATION BLOCKED — geçiş ` +
        "geçerli, ancak hiçbir frozen repository status alanını güncelleyen bir metot sunmuyor " +
        "(bkz. Sprint 3 teslim raporu §7).",
    );
  }
}
