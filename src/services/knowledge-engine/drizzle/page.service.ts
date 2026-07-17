import { randomUUID } from "node:crypto";
import { db } from "@/db/client";
import { PageId, type BlockId } from "@/domain/knowledge-engine/shared/ids";
import type { Page, SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import type { ResolutionMode } from "@/domain/knowledge-engine/shared/enums";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import { isPublishableStatus } from "@/domain/knowledge-engine/lifecycle-invariants";
import { withSerializationRetry } from "./serialization-retry";
import type { CreatePageInput, PageCompositionRejected, PageService } from "../page.service";
import type { PageRepository } from "@/repositories/knowledge-engine/page.repository";
import type { BlockRepository } from "@/repositories/knowledge-engine/block.repository";
import type { EdgeRepository } from "@/repositories/knowledge-engine/edge.repository";
import type { Logger } from "@/lib/knowledge-engine/logger";

/**
 * `DrizzlePageService` — `PageService`in (Sprint 0, frozen) gerçeklemesi.
 */
export class DrizzlePageService implements PageService {
  constructor(
    private readonly pageRepo: PageRepository,
    private readonly blockRepo: BlockRepository,
    private readonly edgeRepo: EdgeRepository,
    private readonly logger: Logger,
  ) {}

  async compose(input: CreatePageInput, actingAs: Role): Promise<Page> {
    const now = new Date();
    const entity: Page = { ...input, id: PageId(randomUUID()), status: "draft", createdAt: now, updatedAt: now };
    await this.pageRepo.insert(entity);
    this.logger.info("page oluşturuldu", { pageId: entity.id, actingAs });
    return entity;
  }

  /**
   * `M-03`: `contradicts` ilişkili iki blok aynı Page'de birlikte
   * yayınlanamaz (Content Spec §10.3).
   *
   * Full Red Team Finding 5: kontrol-sonra-yaz (check-then-act) deseni
   * (`listBlocks`/`edgeRepo` okumaları, SONRA `pageRepo.appendBlock` yazımı)
   * önceden transaction'sızdı — aynı `pageId`ye eşzamanlı iki çağrı, her
   * ikisi de "çakışma yok" görüp M-03'ü ihlal eden iki bloğu birlikte
   * ekleyebilirdi. Düz bir `db.transaction()` bunu KAPATMAZ (Postgres'in
   * varsayılan READ COMMITTED izolasyonu iki eşzamanlı işlemin de AYNI
   * "önce" durumunu okumasına izin verir) — bu yüzden `serializable`
   * izolasyon seviyesi kullanılır: Postgres, birbiriyle çakışan iki
   * eşzamanlı işlemden birini otomatik olarak İPTAL EDER (serialization
   * failure, fırlatılır). Bu, servis katmanında HİÇBİR ham SQL/kilitleme
   * sorgusu YAZILMADAN elde edilir — yalnızca zaten var olan (frozen)
   * repository metotlarına aynı `tx` iletilir.
   *
   * Final Audit Finding A: SERIALIZABLE, retry SÖZLEŞMESİYLE gelir —
   * Postgres, predicate-lock YANLIŞ POZİTİFLERİYLE, birbiriyle hiç
   * çelişmeyen eşzamanlı transaction'ları da 40001 ile iptal edebilir
   * (test suite'inde ~%35 oranında gözlemlendi) ve hint'i açıkça "retried"
   * der. Bu yüzden transaction, yalnızca-40001'e-özgü sınırlı bir retry
   * sarmalayıcısındadır (`withSerializationRetry`). Her deneme callback'i
   * SIFIRDAN çalıştırıp M-03 kontrolünü rakibin COMMIT ETMİŞ satırlarına
   * karşı yeniden yapar — gerçek bir M-03 çakışmasında kaybeden artık
   * throw yerine temiz `err("contradicts_conflict")` alır. Başarı logu
   * kasıtlı olarak transaction'ın DIŞINDADIR: içeride olsaydı, commit-anı
   * iptalinde "eklendi" diye yalan söyler ve retry'da mükerrer basılırdı.
   */
  async appendBlock(
    pageId: PageId,
    blockId: BlockId,
    blockVersion: SemanticVersion,
    position: number,
    resolutionMode: ResolutionMode,
    actingAs: Role,
  ): Promise<Result<void, PageCompositionRejected>> {
    const result = await withSerializationRetry(this.logger, { pageId, blockId }, () =>
      db.transaction(
        async (tx): Promise<Result<void, PageCompositionRejected>> => {
          const block = await this.blockRepo.findById(blockId, tx);
          if (!block || !isPublishableStatus(block.status)) {
            this.logger.warn("page'e blok eklenemedi: blok yayınlanabilir değil", { pageId, blockId, actingAs });
            return err({ reason: "block_not_publishable" });
          }

          const existingBlocks = await this.pageRepo.listBlocks(pageId, tx);
          if (existingBlocks.length > 0) {
            const [contradictsOut, contradictsIn] = await Promise.all([
              this.edgeRepo.outgoing(blockId, "contradicts", tx),
              this.edgeRepo.incoming(blockId, "contradicts", tx),
            ]);
            const contradictedIds = new Set([...contradictsOut.map((e) => e.toId), ...contradictsIn.map((e) => e.fromId)]);
            if (existingBlocks.some((pb) => contradictedIds.has(pb.blockId))) {
              this.logger.warn("page'e blok eklenemedi: contradicts çakışması (M-03)", { pageId, blockId, actingAs });
              return err({ reason: "contradicts_conflict" });
            }
          }

          await this.pageRepo.appendBlock({ pageId, blockId, blockVersion, position, resolutionMode }, tx);
          return ok(undefined);
        },
        { isolationLevel: "serializable" },
      ),
    );

    if (result.ok) {
      this.logger.info("page'e blok eklendi", { pageId, blockId, position, actingAs });
    }
    return result;
  }
}
