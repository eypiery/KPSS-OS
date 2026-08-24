"use server";

import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import { ConceptId } from "@/domain/knowledge-engine/shared/ids";
import type { MergeRejected } from "@/services/knowledge-engine/concept.service";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import { requireAuthenticatedUser, requireKeRole } from "./auth";
import {
  addConceptAliasCore,
  createConceptCore,
  deprecateConceptCore,
  mergeConceptsCore,
  redirectConceptCore,
  renameConceptCore,
  splitConceptCore,
} from "./concepts.core";
import {
  mergeConceptsSchema,
  type AddConceptAliasActionInput,
  type CreateConceptActionInput,
  type DeprecateConceptActionInput,
  type MergeConceptsActionInput,
  type RedirectConceptActionInput,
  type RenameConceptActionInput,
  type SplitConceptActionInput,
} from "./concepts.schema";

/**
 * `concepts.*` — Architecture §7: "registry edits + lifecycle ops".
 * Authority gate: "Domain Owner authority (Content Spec §18.5)".
 *
 * `rename`/`split`/`deprecate`/`redirect`/`createConcept`/`addConceptAlias`
 * hâlâ (P2-E kapsamı DIŞINDA, KASITLI OLARAK dokunulmadı) yalnızca
 * `requireAuthenticatedUser()` kullanır ve `actor`/`actingAs`i client
 * girdisinden olduğu gibi alır — bu dosyanın kendi eski docstring'inin
 * ("B-1 nedeniyle KONTROL EDİLEMEZ") artık STALE olduğu (P2-A `requireKeRole()`
 * ile B-1'i governance.ts/review.ts/blocks.ts'te ZATEN kapattı) bir
 * gerçek, bilinen, belgelenmiş kapsam-dışı boşluktur — bu görev
 * `concepts.*`in TÜM eylem yüzeyini yeniden denetlemez.
 *
 * `mergeConcepts` İSTİSNADIR (P2-E, görev şartnamesi §16 — "if a
 * client-facing merge Server Action exists... use requireKeRole()"):
 * `actor` artık client'tan ASLA alınmaz, `requireKeRole()`ün döndürdüğü
 * sunucu-türetilmiş `userId` ile doldurulur — `governance.ts`/`review.ts`/
 * `blocks.ts` ile AYNI ilke.
 *
 * Çekirdek mantık `concepts.core.ts`tedir (`"use server"` DEĞİL) — Full Red
 * Team Finding 10 (bkz. `blocks.core.ts` doc-comment, ayrıntılı gerekçe
 * orada).
 */

export async function createConcept(input: CreateConceptActionInput): Promise<Concept> {
  await requireAuthenticatedUser();
  return createConceptCore(input);
}

export async function addConceptAlias(input: AddConceptAliasActionInput): Promise<void> {
  await requireAuthenticatedUser();
  return addConceptAliasCore(input);
}

export async function renameConcept(input: RenameConceptActionInput): Promise<Concept> {
  await requireAuthenticatedUser();
  return renameConceptCore(input);
}

export async function mergeConcepts(input: MergeConceptsActionInput): Promise<Result<void, MergeRejected>> {
  const parsed = mergeConceptsSchema.parse(input);
  const actor = await requireKeRole();
  return mergeConceptsCore({ ...parsed, actor: actor.userId });
}

export async function splitConcept(
  input: SplitConceptActionInput,
): Promise<{ readonly originalConceptId: ReturnType<typeof ConceptId> }> {
  await requireAuthenticatedUser();
  return splitConceptCore(input);
}

export async function deprecateConcept(input: DeprecateConceptActionInput): Promise<void> {
  await requireAuthenticatedUser();
  return deprecateConceptCore(input);
}

export async function redirectConcept(input: RedirectConceptActionInput): Promise<void> {
  await requireAuthenticatedUser();
  return redirectConceptCore(input);
}
