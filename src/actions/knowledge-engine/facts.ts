"use server";

import type { FactNode, FactNodeVersion, ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type {
  FactNodeApprovalRejected,
  FactNodeCreationRejected,
  FactNodePromotionRejected,
} from "@/services/knowledge-engine/fact-node.service";
import { withKeActor } from "@/application/ke-authoring-facts";
import { requireKeRole, requireKeRoleAmong } from "./auth";
import { approveFactNodeVersionCore, createFactNodeCore, createFactNodeVersionCore, promoteFactNodeVersionCore } from "./facts.core";
import {
  approveFactNodeVersionActionSchema,
  createFactNodeActionSchema,
  createFactNodeVersionActionSchema,
  promoteFactNodeVersionActionSchema,
  type ApproveFactNodeVersionActionInput,
  type CreateFactNodeActionInput,
  type CreateFactNodeVersionActionInput,
  type PromoteFactNodeVersionActionInput,
} from "./facts.schema";

/**
 * `facts.*` — Architecture §7: "create/version a fact node". Authority
 * gate: Governance §6 RACI "İçerik üretimi" satırı (Author/AI=R,
 * Domain Owner=A) — hiçbir frozen belge FactNode oluşturma/sürümlemeyi
 * TEK bir role (ör. yalnızca "author") DARALTMAZ; `blocks.ts`teki
 * `createBlock`/`createBlockVersion` ile AYNI emsal: `requireKeRole()`
 * HERHANGİ GEÇERLİ bir KE rolünü kabul eder, yeni bir izin listesi İCAT
 * EDİLMEZ (Governance açık bir rol daraltması tanımlamadığından).
 *
 * P2-Q (final backend sweep, B-1 kapatma) — `createFactNode`/
 * `createFactNodeVersion` ÖNCEDEN `requireAuthenticatedUser()` +
 * client-facing `actingAs` kullanıyordu (P2-P'nin bulup KAPSAMI DIŞINDA
 * bıraktığı boşluk). ARTIK `blocks.ts`/`review.ts` ile AYNI desen:
 * `requireKeRole()` sunucu-türetilmiş `{userId, role}` döner, `actingAs`
 * client'tan ASLA alınmaz.
 *
 * MAJOR/MINOR sürüm değişiminde fan-out ARTIK `createVersion`de DEĞİL,
 * `FactNodeService.promoteVersion`dedir (P2-P; Content Spec §9.5 kuyruğu
 * "hedefin daha yeni bir PUBLISHED sürümü" olduğunda dolar — salt yeni bir
 * ADAY sürüm oluşturulduğunda DEĞİL, bkz. `promoteFactNodeVersion`).
 *
 * Çekirdek mantık `facts.core.ts`tedir (`"use server"` DEĞİL) — Full Red
 * Team Finding 10 (bkz. `blocks.core.ts` doc-comment, ayrıntılı gerekçe
 * orada).
 */

export async function createFactNode(
  input: CreateFactNodeActionInput,
): Promise<Result<FactNode, FactNodeCreationRejected>> {
  const parsed = createFactNodeActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => createFactNodeCore({ ...parsed, actingAs: actor.role }));
}

export async function createFactNodeVersion(input: CreateFactNodeVersionActionInput): Promise<FactNodeVersion> {
  const parsed = createFactNodeVersionActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => createFactNodeVersionCore({ ...parsed, actingAs: actor.role }));
}

/**
 * P2-P — FactNode onayı. Governance karar paketi §7.1: "İçerik kabul/ret" →
 * Reviewer, Governance "Karışmaz" — `reviewerId`/`actingAs` client'tan ASLA
 * alınmaz. FactNode'un dört-göz gerektirmeyen (FN-A) AYRI onay modeli
 * nedeniyle Release Manager/Board/domain_owner/unit_owner gibi EK bir
 * yetki İCAT EDİLMEDİ.
 *
 * P2-Q (final backend sweep) — §7.1 "İçerik kabul/ret" TEK bir rol
 * (Reviewer) ADLANDIRDIĞINDAN, P2-P'nin bıraktığı `requireKeRole()`
 * (HERHANGİ KE rolü) yerine `requireKeRoleAmong(["reviewer"])` kullanılır —
 * author/ai_agent/domain_owner/release_manager/governance_board/vb. SADECE
 * BİR KE rolü taşıdıkları için FactNode onaylayamaz.
 */
export async function approveFactNodeVersion(
  input: ApproveFactNodeVersionActionInput,
): Promise<Result<ReviewRecord, FactNodeApprovalRejected>> {
  const parsed = approveFactNodeVersionActionSchema.parse(input);
  const actor = await requireKeRoleAmong(["reviewer"]);
  return withKeActor(actor, () => approveFactNodeVersionCore({ ...parsed, reviewerId: actor.userId, actingAs: actor.role }));
}

/**
 * P2-P — post-onay FactNode yayını. `requireKeRole()` DİĞER `facts.*`/
 * `blocks.*` eylemleriyle AYNI desen (Block'un `promoteUpdateVersion`iyle
 * TUTARLI — P2-N.1: tanıtımın MEKANİK yürütücüsü Reviewer'a
 * DARALTILMADI, GERÇEK yetki zaten kanıt katmanındadır: `promoteVersion`
 * GERÇEK reviewer onay kanıtı olmadan asla ilerlemez, bkz. `fact-node.
 * service.ts`).
 */
export async function promoteFactNodeVersion(
  input: PromoteFactNodeVersionActionInput,
): Promise<Result<FactNode, FactNodePromotionRejected>> {
  const parsed = promoteFactNodeVersionActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => promoteFactNodeVersionCore({ ...parsed, actingAs: actor.role }));
}
