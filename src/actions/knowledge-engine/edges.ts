"use server";

import type { Edge } from "@/domain/knowledge-engine/shared/entities";
import type { EdgeRejected } from "@/services/knowledge-engine/graph.service";
import { requireAuthenticatedUser } from "./auth";
import { getFactFanOutCore, getLearningPathCore, getPrerequisitesOfCore, proposeEdgeCore } from "./edges.core";
import type {
  FactFanOutActionInput,
  LearningPathActionInput,
  PrerequisitesOfActionInput,
  ProposeEdgeActionInput,
} from "./edges.schema";

/**
 * `edges.*` — Architecture §7: "propose edges". Authority gate:
 * "AI may only suggest, never persist (AI Contract §2.2)" — bu aksiyon
 * yalnızca `GraphService.proposeEdge`i çağırır (insan/servis tarafından
 * PERSIST edilen tek yol); AI'ın kendi başına kenar YAZMASI için ayrı bir
 * yol YOKTUR (AI Contract §2.2'ye birebir uygun — icat edilmedi).
 *
 * Çekirdek mantık `edges.core.ts`tedir (`"use server"` DEĞİL) — Full Red
 * Team Finding 10 (bkz. `blocks.core.ts` doc-comment, ayrıntılı gerekçe
 * orada).
 */

export async function proposeEdge(
  input: ProposeEdgeActionInput,
): Promise<{ ok: true; edge: Edge } | { ok: false; error: EdgeRejected }> {
  await requireAuthenticatedUser();
  return proposeEdgeCore(input);
}

export async function getLearningPath(input: LearningPathActionInput): Promise<readonly string[]> {
  await requireAuthenticatedUser();
  return getLearningPathCore(input);
}

export async function getFactFanOut(input: FactFanOutActionInput) {
  await requireAuthenticatedUser();
  return getFactFanOutCore(input);
}

export async function getPrerequisitesOf(input: PrerequisitesOfActionInput) {
  await requireAuthenticatedUser();
  return getPrerequisitesOfCore(input);
}
