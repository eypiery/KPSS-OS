import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import { ConceptId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { MergeRejected } from "@/services/knowledge-engine/concept.service";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import { keServices } from "./wiring";
import {
  addConceptAliasSchema,
  createConceptSchema,
  deprecateConceptSchema,
  mergeConceptsCoreSchema,
  redirectConceptSchema,
  renameConceptSchema,
  splitConceptSchema,
  type AddConceptAliasActionInput,
  type CreateConceptActionInput,
  type DeprecateConceptActionInput,
  type MergeConceptsCoreInput,
  type RedirectConceptActionInput,
  type RenameConceptActionInput,
  type SplitConceptActionInput,
} from "./concepts.schema";

/**
 * `concepts.*` çekirdek mantığı — auth çözümlemesinden AYRI bir dosyada
 * (`"use server"` YOK). Full Red Team Finding 10 (bkz. `blocks.core.ts`
 * doc-comment, ayrıntılı gerekçe orada): bu ayrım, `*Core` fonksiyonlarının
 * kendi başına çağrılabilir bir Server Action RPC uç noktası haline
 * gelmesini önler.
 */

export async function createConceptCore(input: CreateConceptActionInput): Promise<Concept> {
  const parsed = createConceptSchema.parse(input);
  return keServices.conceptService.create(
    {
      canonicalName: parsed.canonicalName,
      shortDefinition: parsed.shortDefinition,
      subject: parsed.subject,
      unitOwnerId: UserId(parsed.unitOwnerId),
      domainOwnerId: UserId(parsed.domainOwnerId),
    },
    parsed.actingAs,
  );
}

export async function addConceptAliasCore(input: AddConceptAliasActionInput): Promise<void> {
  const parsed = addConceptAliasSchema.parse(input);
  return keServices.conceptService.addAlias(ConceptId(parsed.conceptId), parsed.alias, parsed.actingAs);
}

export async function renameConceptCore(input: RenameConceptActionInput): Promise<Concept> {
  const parsed = renameConceptSchema.parse(input);
  return keServices.conceptLifecycleService.rename(
    ConceptId(parsed.conceptId),
    parsed.newCanonicalName,
    UserId(parsed.actor),
    parsed.reason,
  );
}

export async function mergeConceptsCore(input: MergeConceptsCoreInput): Promise<Result<void, MergeRejected>> {
  const parsed = mergeConceptsCoreSchema.parse(input);
  return keServices.conceptLifecycleService.merge(
    ConceptId(parsed.losingConceptId),
    ConceptId(parsed.winningConceptId),
    UserId(parsed.actor),
    parsed.reason,
  );
}

export async function splitConceptCore(
  input: SplitConceptActionInput,
): Promise<{ readonly originalConceptId: ReturnType<typeof ConceptId> }> {
  const parsed = splitConceptSchema.parse(input);
  return keServices.conceptLifecycleService.split(ConceptId(parsed.conceptId), UserId(parsed.actor), parsed.reason);
}

export async function deprecateConceptCore(input: DeprecateConceptActionInput): Promise<void> {
  const parsed = deprecateConceptSchema.parse(input);
  return keServices.conceptLifecycleService.deprecate(ConceptId(parsed.conceptId), UserId(parsed.actor), parsed.reason);
}

export async function redirectConceptCore(input: RedirectConceptActionInput): Promise<void> {
  const parsed = redirectConceptSchema.parse(input);
  return keServices.conceptLifecycleService.redirect(
    ConceptId(parsed.fromConceptId),
    ConceptId(parsed.toConceptId),
    UserId(parsed.actor),
    parsed.reason,
  );
}
