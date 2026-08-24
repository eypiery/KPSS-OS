"use server";

import type { Block, BlockVersion } from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { BlockCreationRejected } from "@/services/knowledge-engine/block.service";
import type { InvalidTransition } from "@/services/knowledge-engine/lifecycle.service";
import { requireAuthenticatedUser } from "./auth";
import { createBlockCore, createBlockVersionCore, submitBlockForReviewCore } from "./blocks.core";
import type {
  CreateBlockActionInput,
  CreateBlockVersionActionInput,
  SubmitBlockForReviewActionInput,
} from "./blocks.schema";

/**
 * `blocks.*` — Architecture §7: "create/version/submit-for-review a block".
 * Authority gate (§7 tablosu): "Author/AI produce; cannot self-approve"
 * — B-1 (rol-kimlik bağı) IMPLEMENTATION BLOCKED olduğundan bu KONTROL
 * EDİLEMEZ; `actingAs` çağırandan olduğu gibi alınıp servise iletilir
 * (bkz. Sprint 7 teslim raporu, "Authority gate" bulgusu).
 *
 * AI-üretim yolu ("AI produce") KASITLI OLARAK burada YOKTUR:
 * `AiAuthoringService`in `ConstrainedTransformer` bağımlılığının hiçbir
 * somut implementasyonu yok (Sprint 6 IMPLEMENTATION BLOCKED — hiçbir
 * frozen belge bir LLM sağlayıcısı belirtmez). Sahte bir üretim yolu
 * YAZILMADI.
 *
 * Çekirdek mantık `blocks.core.ts`tedir (`"use server"` DEĞİL) — Full Red
 * Team Finding 10: bu ayrım, `*Core` fonksiyonlarının kendi başına
 * çağrılabilir bir Server Action RPC uç noktası haline gelmesini önler
 * (bkz. `blocks.core.ts` doc-comment).
 */

export async function createBlock(input: CreateBlockActionInput): Promise<Result<Block, BlockCreationRejected>> {
  await requireAuthenticatedUser();
  return createBlockCore(input);
}

/** P2-D — `created_by` sunucu oturumundan alınır, `input`den ASLA (client `createdBy`/`authorId` göndermez, gönderse de yok sayılırdı — bkz. `blocks.core.ts` doc'u). */
export async function createBlockVersion(input: CreateBlockVersionActionInput): Promise<BlockVersion> {
  const user = await requireAuthenticatedUser();
  return createBlockVersionCore(input, user.id);
}

export async function submitBlockForReview(
  input: SubmitBlockForReviewActionInput,
): Promise<Result<KeStatus, InvalidTransition>> {
  await requireAuthenticatedUser();
  return submitBlockForReviewCore(input);
}
