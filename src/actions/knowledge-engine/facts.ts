"use server";

import type { FactNode, FactNodeVersion } from "@/domain/knowledge-engine/shared/entities";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { FactNodeCreationRejected } from "@/services/knowledge-engine/fact-node.service";
import { requireAuthenticatedUser } from "./auth";
import { createFactNodeCore, createFactNodeVersionCore } from "./facts.core";
import type { CreateFactNodeActionInput, CreateFactNodeVersionActionInput } from "./facts.schema";

/**
 * `facts.*` — Architecture §7: "create/version a fact node". Authority
 * gate: "Author + owner; MAJOR change triggers fan-out (§19.6)" — B-1
 * nedeniyle KONTROL EDİLEMEZ; `actingAs` olduğu gibi iletilir.
 *
 * MAJOR sürüm değişiminde fan-out (`FactNodeService.createVersion` içinde,
 * Sprint 3 "best-effort, non-transactional") zaten servis katmanında
 * tetiklenir — bu aksiyon o davranışı DEĞİŞTİRMEZ, yalnızca çağırır.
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
