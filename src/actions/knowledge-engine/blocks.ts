"use server";

import type { Block, BlockVersion } from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { BlockCreationRejected, PromotionRejected } from "@/services/knowledge-engine/block.service";
import type { InvalidTransition } from "@/services/knowledge-engine/lifecycle.service";
import { withKeActor } from "@/application/ke-authoring-facts";
import { requireKeRole } from "./auth";
import { createBlockCore, createBlockVersionCore, promoteBlockUpdateVersionCore, submitBlockForReviewCore } from "./blocks.core";
import {
  createBlockActionSchema,
  createBlockVersionActionSchema,
  promoteBlockUpdateVersionActionSchema,
  submitBlockForReviewActionSchema,
  type CreateBlockActionInput,
  type CreateBlockVersionActionInput,
  type PromoteBlockUpdateVersionActionInput,
  type SubmitBlockForReviewActionInput,
} from "./blocks.schema";

/**
 * `blocks.*` — Architecture §7: "create/version/submit-for-review a block".
 * Authority gate (§7 tablosu): "Author/AI produce; cannot self-approve".
 *
 * P2-D.1 (pre-production kapanış) — B-1 (rol-kimlik bağı) ARTIK KONTROL
 * EDİLİR: bu üç fonksiyon `governance.ts`/`review.ts` ile AYNI desen,
 * `requireKeRole()` kullanır. Önceden yalnızca `requireAuthenticatedUser()`
 * çağrılıyordu ve `actingAs` client girdisinden (`z.enum(ROLE_VALUES)`,
 * hiçbir DB `ke_role` çapraz-denetimi olmadan) doğrudan servise iletiliyordu
 * — bu, `profiles.ke_role` NULL olan (KE rolü olmayan, ör. sıradan bir
 * öğrenci) bir kullanıcının bile geçerli bir `actingAs` DEĞERİ seçerek Block
 * oluşturabilmesi/sürümleyebilmesi/review'e sunabilmesi anlamına geliyordu
 * (bkz. P2-D.1 teslim raporu, "Client-derived actingAs authority" bulgusu).
 * `actingAs` artık `input`in (client şeması) bir parçası DEĞİLDİR —
 * `requireKeRole()`ün döndürdüğü sunucu-türetilmiş `{userId, role}` ile
 * doldurulur, `governance.ts`/`review.ts`teki "kimlik alanları istemciden
 * asla kabul edilmez" ilkesiyle birebir aynı.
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
  const parsed = createBlockActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => createBlockCore({ ...parsed, actingAs: actor.role }));
}

export async function createBlockVersion(input: CreateBlockVersionActionInput): Promise<BlockVersion> {
  const parsed = createBlockVersionActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => createBlockVersionCore({ ...parsed, createdBy: actor.userId, actingAs: actor.role }));
}

export async function submitBlockForReview(
  input: SubmitBlockForReviewActionInput,
): Promise<Result<KeStatus, InvalidTransition>> {
  const parsed = submitBlockForReviewActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => submitBlockForReviewCore({ ...parsed, actingAs: actor.role }));
}

/**
 * P2-O — post-yayın TAM sürüm tanıtımı. `requireKeRole()` DIĞER `blocks.*`
 * eylemleriyle AYNI desen — belirli bir role (ör. Release Manager) DAR
 * bir izin listesi İCAT EDİLMEDİ (P2-N.1: içerik kabul/ret Reviewer
 * yetkisidir, Governance "karışmaz"; GERÇEK koruma zaten `BlockService.
 * promoteUpdateVersion`in KENDİSİNDEDİR — dört-göz + gerçek exact-version
 * onay kanıtı).
 */
export async function promoteBlockUpdateVersion(
  input: PromoteBlockUpdateVersionActionInput,
): Promise<Result<Block, PromotionRejected>> {
  const parsed = promoteBlockUpdateVersionActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => promoteBlockUpdateVersionCore({ ...parsed, actingAs: actor.role }));
}
