"use server";

import type { FactNode, FactNodeVersion, ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { FactNodeCreationRejected, FactNodePromotionRejected } from "@/services/knowledge-engine/fact-node.service";
import { requireAuthenticatedUser, requireKeRole } from "./auth";
import { approveFactNodeVersionCore, createFactNodeCore, createFactNodeVersionCore, promoteFactNodeVersionCore } from "./facts.core";
import {
  approveFactNodeVersionActionSchema,
  promoteFactNodeVersionActionSchema,
  type ApproveFactNodeVersionActionInput,
  type CreateFactNodeActionInput,
  type CreateFactNodeVersionActionInput,
  type PromoteFactNodeVersionActionInput,
} from "./facts.schema";

/**
 * `facts.*` — Architecture §7: "create/version a fact node". Authority
 * gate: "Author + owner" — `createFactNode`/`createFactNodeVersion` HÂLÂ
 * B-1 nedeniyle KONTROL EDİLEMEZ (`actingAs` client-facing kabul edilir,
 * `requireAuthenticatedUser()` yeterli sayılır) — bu, P2-P'nin kapsamı
 * DIŞINDA, ÖNCEDEN VAR OLAN bir boşluktur (final backend sweep'e not
 * düşülür; bkz. teslim raporu). YENİ eklenen `approveFactNodeVersion`/
 * `promoteFactNodeVersion` bu boşluğu TEKRARLAMAZ — `requireKeRole()`
 * kullanır (bkz. kendi doc-comment'leri).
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
  await requireAuthenticatedUser();
  return createFactNodeCore(input);
}

export async function createFactNodeVersion(input: CreateFactNodeVersionActionInput): Promise<FactNodeVersion> {
  await requireAuthenticatedUser();
  return createFactNodeVersionCore(input);
}

/**
 * P2-P — FactNode onayı. Governance karar paketi §7.1: "İçerik kabul/ret" →
 * Reviewer, Governance "Karışmaz" — `blocks.ts`/`review.ts` ile AYNI desen,
 * `requireKeRole()` kullanır; `reviewerId`/`actingAs` client'tan ASLA
 * alınmaz. FactNode'un dört-göz gerektirmeyen (FN-A) AYRI onay modeli
 * nedeniyle Release Manager/Board/domain_owner/unit_owner gibi EK bir
 * yetki İCAT EDİLMEDİ.
 */
export async function approveFactNodeVersion(input: ApproveFactNodeVersionActionInput): Promise<ReviewRecord> {
  const parsed = approveFactNodeVersionActionSchema.parse(input);
  const actor = await requireKeRole();
  return approveFactNodeVersionCore({ ...parsed, reviewerId: actor.userId, actingAs: actor.role });
}

/** P2-P — post-onay FactNode yayını. `requireKeRole()` DİĞER `facts.*`/`blocks.*` eylemleriyle AYNI desen. */
export async function promoteFactNodeVersion(
  input: PromoteFactNodeVersionActionInput,
): Promise<Result<FactNode, FactNodePromotionRejected>> {
  const parsed = promoteFactNodeVersionActionSchema.parse(input);
  const actor = await requireKeRole();
  return promoteFactNodeVersionCore({ ...parsed, actingAs: actor.role });
}
