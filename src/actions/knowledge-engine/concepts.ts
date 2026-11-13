"use server";

import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import { ConceptId } from "@/domain/knowledge-engine/shared/ids";
import type { MergeRejected } from "@/services/knowledge-engine/concept.service";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import { withKeActor } from "@/application/ke-authoring-facts";
import { requireKeRole } from "./auth";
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
  addConceptAliasSchema,
  createConceptSchema,
  deprecateConceptSchema,
  mergeConceptsSchema,
  redirectConceptSchema,
  renameConceptSchema,
  splitConceptSchema,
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
 * P2-E.1 (AUTHZ boşluğu TAMAMEN kapatıldı) — TÜM YEDİ fonksiyon (P2-E'nin
 * yalnızca `mergeConcepts`i kapattığı yerden) artık `requireKeRole()`
 * kullanır (`governance.ts`/`review.ts`/`blocks.ts` ile AYNI ilke).
 * `actor`/`actingAs` client'tan ASLA alınmaz — `requireKeRole()`ün
 * döndürdüğü sunucu-türetilmiş `{userId, role}` ile doldurulur. Bu
 * dosyanın eski docstring'i ("B-1 nedeniyle KONTROL EDİLEMEZ") P2-D.1'de
 * zaten STALE olarak işaretlenmişti (P2-A `requireKeRole()` ile B-1'i
 * ZATEN kapattı); P2-E.1 bu son eylem yüzeyini de o kapanışa taşır —
 * artık HİÇBİR `concepts.*` mutasyonu client-claimed kimlikle çalışmaz.
 *
 * Çekirdek mantık `concepts.core.ts`tedir (`"use server"` DEĞİL) — Full Red
 * Team Finding 10 (bkz. `blocks.core.ts` doc-comment, ayrıntılı gerekçe
 * orada).
 */

export async function createConcept(input: CreateConceptActionInput): Promise<Concept> {
  const parsed = createConceptSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => createConceptCore({ ...parsed, actingAs: actor.role }));
}

export async function addConceptAlias(input: AddConceptAliasActionInput): Promise<void> {
  const parsed = addConceptAliasSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => addConceptAliasCore({ ...parsed, actingAs: actor.role }));
}

export async function renameConcept(input: RenameConceptActionInput): Promise<Concept> {
  const parsed = renameConceptSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => renameConceptCore({ ...parsed, actor: actor.userId }));
}

export async function mergeConcepts(input: MergeConceptsActionInput): Promise<Result<void, MergeRejected>> {
  const parsed = mergeConceptsSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => mergeConceptsCore({ ...parsed, actor: actor.userId }));
}

export async function splitConcept(
  input: SplitConceptActionInput,
): Promise<{ readonly originalConceptId: ReturnType<typeof ConceptId> }> {
  const parsed = splitConceptSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => splitConceptCore({ ...parsed, actor: actor.userId }));
}

export async function deprecateConcept(input: DeprecateConceptActionInput): Promise<void> {
  const parsed = deprecateConceptSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => deprecateConceptCore({ ...parsed, actor: actor.userId }));
}

export async function redirectConcept(input: RedirectConceptActionInput): Promise<void> {
  const parsed = redirectConceptSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => redirectConceptCore({ ...parsed, actor: actor.userId }));
}
