"use server";

import type { Edge } from "@/domain/knowledge-engine/shared/entities";
import type { EdgeRejected } from "@/services/knowledge-engine/graph.service";
import { withKeActor } from "@/application/ke-authoring-facts";
import { requireAuthenticatedUser, requireKeRole } from "./auth";
import { getFactFanOutCore, getLearningPathCore, getPrerequisitesOfCore, proposeEdgeCore } from "./edges.core";
import {
  proposeEdgeActionSchema,
  type FactFanOutActionInput,
  type LearningPathActionInput,
  type PrerequisitesOfActionInput,
  type ProposeEdgeActionInput,
} from "./edges.schema";

/**
 * `edges.*` — Architecture §7: "propose edges". Authority gate:
 * "AI may only suggest, never persist (AI Contract §2.2)" — bu aksiyon
 * yalnızca `GraphService.proposeEdge`i çağırır (insan/servis tarafından
 * PERSIST edilen tek yol); AI'ın kendi başına kenar YAZMASI için ayrı bir
 * yol YOKTUR (AI Contract §2.2'ye birebir uygun — icat edilmedi). Hiçbir
 * frozen belge bunu TEK bir role DARALTMAZ; `blocks.ts`teki `createBlock`
 * ile AYNI emsal, `requireKeRole()` HERHANGİ geçerli bir KE rolünü kabul
 * eder.
 *
 * P2-Q (final backend sweep, B-1 kapatma) — `proposeEdge` ÖNCEDEN
 * `requireAuthenticatedUser()` + client-facing `actingAs` kullanıyordu
 * (facts.ts'in P2-P'de bulduğu boşlukla AYNI kalıp). ARTIK `blocks.ts` ile
 * AYNI desen: `requireKeRole()` sunucu-türetilmiş `{userId, role}` döner,
 * `actingAs` client'tan ASLA alınmaz. Salt-okunur sorgular (`getLearningPath`/
 * `getFactFanOut`/`getPrerequisitesOf`) `requireAuthenticatedUser()`de KALIR
 * — kimlik/yetki alanı taşımazlar, yalnızca geçerli bir oturum yeterlidir.
 *
 * Çekirdek mantık `edges.core.ts`tedir (`"use server"` DEĞİL) — Full Red
 * Team Finding 10 (bkz. `blocks.core.ts` doc-comment, ayrıntılı gerekçe
 * orada).
 */

export async function proposeEdge(
  input: ProposeEdgeActionInput,
): Promise<{ ok: true; edge: Edge } | { ok: false; error: EdgeRejected }> {
  const parsed = proposeEdgeActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => proposeEdgeCore({ ...parsed, actingAs: actor.role }));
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
