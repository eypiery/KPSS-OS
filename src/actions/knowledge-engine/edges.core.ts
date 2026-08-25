import type { Edge } from "@/domain/knowledge-engine/shared/entities";
import { BlockId, FactNodeId } from "@/domain/knowledge-engine/shared/ids";
import type { EdgeRejected } from "@/services/knowledge-engine/graph.service";
import { keServices } from "./wiring";
import {
  factFanOutSchema,
  learningPathSchema,
  prerequisitesOfSchema,
  proposeEdgeCoreSchema,
  type FactFanOutActionInput,
  type LearningPathActionInput,
  type PrerequisitesOfActionInput,
  type ProposeEdgeCoreInput,
} from "./edges.schema";

/**
 * `edges.*` çekirdek mantığı — auth çözümlemesinden AYRI bir dosyada
 * (`"use server"` YOK). Full Red Team Finding 10 (bkz. `blocks.core.ts`
 * doc-comment, ayrıntılı gerekçe orada): bu ayrım, `*Core` fonksiyonlarının
 * kendi başına çağrılabilir bir Server Action RPC uç noktası haline
 * gelmesini önler.
 */

export async function proposeEdgeCore(
  input: ProposeEdgeCoreInput,
): Promise<{ ok: true; edge: Edge } | { ok: false; error: EdgeRejected }> {
  const parsed = proposeEdgeCoreSchema.parse(input);
  return keServices.graphService.proposeEdge(
    { fromId: parsed.fromId, toId: parsed.toId, edgeType: parsed.edgeType, taxonomyTier: parsed.taxonomyTier },
    parsed.actingAs,
  );
}

export async function getLearningPathCore(input: LearningPathActionInput): Promise<readonly string[]> {
  const parsed = learningPathSchema.parse(input);
  return keServices.graphService.learningPath(parsed.fromId);
}

/** `GraphService.factFanOut` Sprint 3'te IMPLEMENTATION BLOCKED'dır (frozen dönüş tipi yanlış, bkz. teslim raporu §7); bu aksiyon o hatayı gizlemez. */
export async function getFactFanOutCore(input: FactFanOutActionInput) {
  const parsed = factFanOutSchema.parse(input);
  return keServices.graphService.factFanOut(FactNodeId(parsed.factNodeId));
}

export async function getPrerequisitesOfCore(input: PrerequisitesOfActionInput) {
  const parsed = prerequisitesOfSchema.parse(input);
  return keServices.graphService.prerequisitesOf(BlockId(parsed.blockId));
}
