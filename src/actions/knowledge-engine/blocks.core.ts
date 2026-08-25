import type { Block, BlockVersion } from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import { BlockId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import { formatEntityRef } from "@/services/knowledge-engine/drizzle/entity-ref";
import type { BlockCreationRejected, PromotionRejected } from "@/services/knowledge-engine/block.service";
import type { InvalidTransition } from "@/services/knowledge-engine/lifecycle.service";
import { keServices } from "./wiring";
import {
  createBlockCoreSchema,
  createBlockVersionCoreSchema,
  promoteBlockUpdateVersionCoreSchema,
  submitBlockForReviewCoreSchema,
  type CreateBlockCoreInput,
  type CreateBlockVersionCoreInput,
  type PromoteBlockUpdateVersionCoreInput,
  type SubmitBlockForReviewCoreInput,
} from "./blocks.schema";

/**
 * `blocks.*` çekirdek mantığı — auth çözümlemesinden AYRI bir dosyada
 * (`"use server"` YOK).
 *
 * Full Red Team Finding 10: bu fonksiyonlar önceden `blocks.ts`ten (bir
 * `"use server"` dosyası) export ediliyordu — Next.js'te bir `"use server"`
 * dosyasındaki HER export edilen async fonksiyon, o dosyayı hiçbir istemci
 * bileşeni import etmese bile, kendi başına çağrılabilir bir Server Action
 * RPC uç noktası haline gelir. Bu, `requireAuthenticatedUser()` auth
 * kapısını BYPASS eden, doğrudan erişilebilir bir yüzey yaratıyordu. Bu
 * dosyanın `"use server"` DEĞİLDİR — yalnızca `blocks.ts`teki (asıl Server
 * Action dosyası) auth-gated sarmalayıcılar ve entegrasyon testleri
 * tarafından import edilir; kendisi asla bir RPC uç noktası olarak
 * yayınlanmaz.
 */

export async function createBlockCore(
  input: CreateBlockCoreInput,
): Promise<Result<Block, BlockCreationRejected>> {
  const parsed = createBlockCoreSchema.parse(input);
  return keServices.blockService.create(
    {
      type: parsed.type,
      plane: parsed.plane,
      subject: parsed.subject,
      status: parsed.status,
      scope: parsed.scope,
      supportsRef: parsed.supportsRef === null ? null : BlockId(parsed.supportsRef),
      unitOwnerId: UserId(parsed.unitOwnerId),
      domainOwnerId: UserId(parsed.domainOwnerId),
    },
    parsed.actingAs,
  );
}

/**
 * P2-D.1 — `createdBy`/`actingAs` ikisi de `governance.core.ts`/`review.core.ts`
 * ile AYNI desen: bu Core fonksiyon `input`in İÇİNDE kimlik/yetki alanlarını
 * kabul EDER (Section 7'nin izin verdiği durum — "core fonksiyonlar actor ID
 * kabul edebilir, YALNIZCA dışarıdaki güvenilir servis/action katmanı
 * bunları sağlıyorsa"). `blocks.ts` (`"use server"`) bu alanları asla
 * client'tan almaz — `requireKeRole()`ün döndürdüğü sunucu-türetilmiş
 * `{userId, role}` ile doldurur (bkz. `blocks.ts` dosya başı notu).
 */
export async function createBlockVersionCore(input: CreateBlockVersionCoreInput): Promise<BlockVersion> {
  const parsed = createBlockVersionCoreSchema.parse(input);
  return keServices.blockService.createVersion(
    BlockId(parsed.blockId),
    {
      blockId: BlockId(parsed.blockId),
      version: parsed.version,
      body: parsed.body,
      createdBy: UserId(parsed.createdBy),
    },
    parsed.actingAs,
  );
}

/** `submit-for-review` — `LifecycleService.transition("block:<id>", "draft", "review", actingAs)`. */
export async function submitBlockForReviewCore(
  input: SubmitBlockForReviewCoreInput,
): Promise<Result<KeStatus, InvalidTransition>> {
  const parsed = submitBlockForReviewCoreSchema.parse(input);
  return keServices.lifecycleService.transition(
    formatEntityRef("block", parsed.blockId),
    "draft",
    "review",
    parsed.actingAs,
  );
}

/**
 * P2-O — post-yayın TAM sürüm tanıtımı. `BlockService.promoteUpdateVersion`i
 * ÇAĞIRIR (`LifecycleService.transition` DEĞİL — `status` DEĞİŞMEZ).
 */
export async function promoteBlockUpdateVersionCore(
  input: PromoteBlockUpdateVersionCoreInput,
): Promise<Result<Block, PromotionRejected>> {
  const parsed = promoteBlockUpdateVersionCoreSchema.parse(input);
  return keServices.blockService.promoteUpdateVersion(
    {
      blockId: BlockId(parsed.blockId),
      candidateVersion: parsed.candidateVersion,
      expectedCurrentPublishedVersion: parsed.expectedCurrentPublishedVersion,
    },
    parsed.actingAs,
  );
}
