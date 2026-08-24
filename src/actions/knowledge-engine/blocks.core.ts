import type { Block, BlockVersion } from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import { BlockId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import { formatEntityRef } from "@/services/knowledge-engine/drizzle/entity-ref";
import type { BlockCreationRejected } from "@/services/knowledge-engine/block.service";
import type { InvalidTransition } from "@/services/knowledge-engine/lifecycle.service";
import { keServices } from "./wiring";
import {
  createBlockSchema,
  createBlockVersionSchema,
  submitBlockForReviewSchema,
  type CreateBlockActionInput,
  type CreateBlockVersionActionInput,
  type SubmitBlockForReviewActionInput,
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
  input: CreateBlockActionInput,
): Promise<Result<Block, BlockCreationRejected>> {
  const parsed = createBlockSchema.parse(input);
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
 * P2-D — `createdBy` KASITLI OLARAK `input`in (client şeması) bir parçası
 * DEĞİLDİR: `blocks.schema.ts`teki `createBlockVersionSchema` bu alanı hiç
 * taşımaz, çağıran (`blocks.ts`) sunucu oturumundan (`requireAuthenticatedUser`)
 * aldığı kimliği burada AYRI bir parametre olarak geçirir — P2-A'nın
 * `governance.ts`/`review.ts`teki "kimlik alanları istemciden asla kabul
 * edilmez" ilkesiyle aynı sınır, yalnızca bu dosyanın (henüz `requireKeRole`e
 * geçmemiş, bkz. dosya başı notu) kendi mevcut `actingAs` deseniyle
 * çakışmaması için `input`e gömülmek yerine ayrı parametre olarak tutulur.
 */
export async function createBlockVersionCore(
  input: CreateBlockVersionActionInput,
  createdBy: string,
): Promise<BlockVersion> {
  const parsed = createBlockVersionSchema.parse(input);
  return keServices.blockService.createVersion(
    BlockId(parsed.blockId),
    { blockId: BlockId(parsed.blockId), version: parsed.version, body: parsed.body, createdBy: UserId(createdBy) },
    parsed.actingAs,
  );
}

/** `submit-for-review` — `LifecycleService.transition("block:<id>", "draft", "review", actingAs)`. */
export async function submitBlockForReviewCore(
  input: SubmitBlockForReviewActionInput,
): Promise<Result<KeStatus, InvalidTransition>> {
  const parsed = submitBlockForReviewSchema.parse(input);
  return keServices.lifecycleService.transition(
    formatEntityRef("block", parsed.blockId),
    "draft",
    "review",
    parsed.actingAs,
  );
}
