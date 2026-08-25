import type { FactNode, FactNodeVersion, ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import { ConceptId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type {
  FactNodeApprovalRejected,
  FactNodeCreationRejected,
  FactNodePromotionRejected,
} from "@/services/knowledge-engine/fact-node.service";
import { keServices } from "./wiring";
import {
  approveFactNodeVersionCoreSchema,
  createFactNodeCoreSchema,
  createFactNodeVersionCoreSchema,
  promoteFactNodeVersionCoreSchema,
  type ApproveFactNodeVersionCoreInput,
  type CreateFactNodeCoreInput,
  type CreateFactNodeVersionCoreInput,
  type PromoteFactNodeVersionCoreInput,
} from "./facts.schema";

/**
 * `facts.*` çekirdek mantığı — auth çözümlemesinden AYRI bir dosyada
 * (`"use server"` YOK). Full Red Team Finding 10 (bkz. `blocks.core.ts`
 * doc-comment, ayrıntılı gerekçe orada): bu ayrım, `*Core` fonksiyonlarının
 * kendi başına çağrılabilir bir Server Action RPC uç noktası haline
 * gelmesini önler.
 */

export async function createFactNodeCore(
  input: CreateFactNodeCoreInput,
): Promise<Result<FactNode, FactNodeCreationRejected>> {
  const parsed = createFactNodeCoreSchema.parse(input);
  return keServices.factNodeService.create(
    {
      conceptId: ConceptId(parsed.conceptId),
      volatilityTier: parsed.volatilityTier,
      unitOwnerId: UserId(parsed.unitOwnerId),
      domainOwnerId: UserId(parsed.domainOwnerId),
    },
    parsed.actingAs,
  );
}

export async function createFactNodeVersionCore(input: CreateFactNodeVersionCoreInput): Promise<FactNodeVersion> {
  const parsed = createFactNodeVersionCoreSchema.parse(input);
  return keServices.factNodeService.createVersion(
    FactNodeId(parsed.factNodeId),
    { factNodeId: FactNodeId(parsed.factNodeId), version: parsed.version, canonicalValue: parsed.canonicalValue },
    parsed.actingAs,
  );
}

/**
 * P2-Q — `FactNodeService.approveVersion`i ÇAĞIRIR (`ReviewService.
 * approveFactNodeVersion`i DOĞRUDAN DEĞİL — final backend sweep, "öksüz
 * onay" bulgusu: `ReviewService` polimorfik/entite-bağımsızdır, TAM
 * FactNode/sürüm var mı denetlemez; bu denetim ARTIK entite-sahibi
 * `FactNodeService`dedir, bkz. `FactNodeApprovalRejected` doc'u).
 */
export async function approveFactNodeVersionCore(
  input: ApproveFactNodeVersionCoreInput,
): Promise<Result<ReviewRecord, FactNodeApprovalRejected>> {
  const parsed = approveFactNodeVersionCoreSchema.parse(input);
  return keServices.factNodeService.approveVersion(
    { factNodeId: FactNodeId(parsed.factNodeId), version: parsed.version, reviewerId: UserId(parsed.reviewerId) },
    parsed.actingAs,
  );
}

/** P2-P — `FactNodeService.promoteVersion`i ÇAĞIRIR (`LifecycleService.transition` DEĞİL — FactNode'un `status` kolonu yoktur). */
export async function promoteFactNodeVersionCore(
  input: PromoteFactNodeVersionCoreInput,
): Promise<Result<FactNode, FactNodePromotionRejected>> {
  const parsed = promoteFactNodeVersionCoreSchema.parse(input);
  return keServices.factNodeService.promoteVersion(
    {
      factNodeId: FactNodeId(parsed.factNodeId),
      candidateVersion: parsed.candidateVersion,
      expectedCurrentPublishedVersion: parsed.expectedCurrentPublishedVersion,
    },
    parsed.actingAs,
  );
}
