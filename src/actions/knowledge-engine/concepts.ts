"use server";

import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import { ConceptId } from "@/domain/knowledge-engine/shared/ids";
import { requireAuthenticatedUser } from "./auth";
import {
  addConceptAliasCore,
  createConceptCore,
  deprecateConceptCore,
  mergeConceptsCore,
  redirectConceptCore,
  renameConceptCore,
  splitConceptCore,
} from "./concepts.core";
import type {
  AddConceptAliasActionInput,
  CreateConceptActionInput,
  DeprecateConceptActionInput,
  MergeConceptsActionInput,
  RedirectConceptActionInput,
  RenameConceptActionInput,
  SplitConceptActionInput,
} from "./concepts.schema";

/**
 * `concepts.*` — Architecture §7: "registry edits + lifecycle ops".
 * Authority gate: "Domain Owner authority (Content Spec §18.5)" — B-1
 * nedeniyle KONTROL EDİLEMEZ; `actingAs`/`actor` olduğu gibi iletilir.
 *
 * `rename`/`merge`/`deprecate` Sprint 3'te IMPLEMENTATION BLOCKED'dır
 * (repository UPDATE metodu yok) — bu aksiyonlar o hatayı GİZLEMEZ.
 * `split`/`redirect` gerçekten çalışır.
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

export async function mergeConcepts(input: MergeConceptsActionInput): Promise<void> {
  await requireAuthenticatedUser();
  return mergeConceptsCore(input);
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
