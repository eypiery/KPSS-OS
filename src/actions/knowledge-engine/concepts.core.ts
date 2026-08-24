import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import { ConceptId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { MergeRejected } from "@/services/knowledge-engine/concept.service";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import { keServices } from "./wiring";
import {
  addConceptAliasCoreSchema,
  createConceptCoreSchema,
  deprecateConceptCoreSchema,
  mergeConceptsCoreSchema,
  redirectConceptCoreSchema,
  renameConceptCoreSchema,
  splitConceptCoreSchema,
  type AddConceptAliasCoreInput,
  type CreateConceptCoreInput,
  type DeprecateConceptCoreInput,
  type MergeConceptsCoreInput,
  type RedirectConceptCoreInput,
  type RenameConceptCoreInput,
  type SplitConceptCoreInput,
} from "./concepts.schema";

/**
 * `concepts.*` çekirdek mantığı — auth çözümlemesinden AYRI bir dosyada
 * (`"use server"` YOK). Full Red Team Finding 10 (bkz. `blocks.core.ts`
 * doc-comment, ayrıntılı gerekçe orada): bu ayrım, `*Core` fonksiyonlarının
 * kendi başına çağrılabilir bir Server Action RPC uç noktası haline
 * gelmesini önler.
 *
 * P2-E.1 — TÜM altı fonksiyon artık `*CoreInput` (kimlik/yetki alanlarını
 * İÇEREN) alır — `governance.core.ts`/`review.core.ts` ile AYNI desen
 * (Section 7'nin izin verdiği durum: "core fonksiyonlar actor ID kabul
 * edebilir, YALNIZCA dışarıdaki güvenilir servis/action katmanı bunları
 * sağlıyorsa"). `concepts.ts` (`"use server"`) bu alanları asla client'tan
 * almaz.
 */

export async function createConceptCore(input: CreateConceptCoreInput): Promise<Concept> {
  const parsed = createConceptCoreSchema.parse(input);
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

export async function addConceptAliasCore(input: AddConceptAliasCoreInput): Promise<void> {
  const parsed = addConceptAliasCoreSchema.parse(input);
  return keServices.conceptService.addAlias(ConceptId(parsed.conceptId), parsed.alias, parsed.actingAs);
}

export async function renameConceptCore(input: RenameConceptCoreInput): Promise<Concept> {
  const parsed = renameConceptCoreSchema.parse(input);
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
  input: SplitConceptCoreInput,
): Promise<{ readonly originalConceptId: ReturnType<typeof ConceptId> }> {
  const parsed = splitConceptCoreSchema.parse(input);
  return keServices.conceptLifecycleService.split(ConceptId(parsed.conceptId), UserId(parsed.actor), parsed.reason);
}

export async function deprecateConceptCore(input: DeprecateConceptCoreInput): Promise<void> {
  const parsed = deprecateConceptCoreSchema.parse(input);
  return keServices.conceptLifecycleService.deprecate(ConceptId(parsed.conceptId), UserId(parsed.actor), parsed.reason);
}

export async function redirectConceptCore(input: RedirectConceptCoreInput): Promise<void> {
  const parsed = redirectConceptCoreSchema.parse(input);
  return keServices.conceptLifecycleService.redirect(
    ConceptId(parsed.fromConceptId),
    ConceptId(parsed.toConceptId),
    UserId(parsed.actor),
    parsed.reason,
  );
}
