import type { FactNode, FactNodeVersion } from "@/domain/knowledge-engine/shared/entities";
import { ConceptId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { FactNodeCreationRejected } from "@/services/knowledge-engine/fact-node.service";
import { keServices } from "./wiring";
import {
  createFactNodeSchema,
  createFactNodeVersionSchema,
  type CreateFactNodeActionInput,
  type CreateFactNodeVersionActionInput,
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
