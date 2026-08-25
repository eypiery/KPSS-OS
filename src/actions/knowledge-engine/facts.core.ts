import type { FactNode, FactNodeVersion, ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import { ConceptId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { FactNodeCreationRejected, FactNodePromotionRejected } from "@/services/knowledge-engine/fact-node.service";
import { formatEntityRef } from "@/services/knowledge-engine/drizzle/entity-ref";
import { keServices } from "./wiring";
import {
  approveFactNodeVersionCoreSchema,
  createFactNodeSchema,
  createFactNodeVersionSchema,
  promoteFactNodeVersionCoreSchema,
  type ApproveFactNodeVersionCoreInput,
  type CreateFactNodeActionInput,
  type CreateFactNodeVersionActionInput,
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
  input: CreateFactNodeActionInput,
): Promise<Result<FactNode, FactNodeCreationRejected>> {
  const parsed = createFactNodeSchema.parse(input);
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

export async function createFactNodeVersionCore(input: CreateFactNodeVersionActionInput): Promise<FactNodeVersion> {
  const parsed = createFactNodeVersionSchema.parse(input);
  return keServices.factNodeService.createVersion(
    FactNodeId(parsed.factNodeId),
    { factNodeId: FactNodeId(parsed.factNodeId), version: parsed.version, canonicalValue: parsed.canonicalValue },
    parsed.actingAs,
  );
}

/**
 * P2-P — `ReviewService.approveFactNodeVersion`i ÇAĞIRIR (`submitOutcome`
 * DEĞİL — FactNode'un dört-göz gerektirmeyen AYRI onay yolu, bkz. o metodun
 * doc'u).
 */
export async function approveFactNodeVersionCore(input: ApproveFactNodeVersionCoreInput): Promise<ReviewRecord> {
  const parsed = approveFactNodeVersionCoreSchema.parse(input);
  return keServices.reviewService.approveFactNodeVersion(
    {
      contentRef: formatEntityRef("fact_node", parsed.factNodeId),
      contentVersion: parsed.version,
      reviewerId: UserId(parsed.reviewerId),
    },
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
