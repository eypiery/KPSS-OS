import { InvalidIdError } from "./errors";

/**
 * Knowledge Engine — brand'lenmiş kimlik tipleri.
 *
 * Technical Architecture §2 (Domain Mapping) ve §3.3 (Core tables), her
 * agregat için global benzersiz bir `id` (uuid) tanımlar. Brand'leme,
 * derleme zamanında bir `FactNodeId`'nin yanlışlıkla bir `ConceptId`
 * yerine kullanılmasını engeller; bu iş kuralı değil, tip güvenliği
 * altyapısıdır.
 */

declare const brandSymbol: unique symbol;

export type Brand<T, B extends string> = T & { readonly [brandSymbol]: B };

function makeIdFactory<B extends string>(brand: B) {
  return (value: string): Brand<string, B> => {
    if (value.trim().length === 0) {
      throw new InvalidIdError(brand, value);
    }
    return value as Brand<string, B>;
  };
}

export type FactNodeId = Brand<string, "FactNodeId">;
export const FactNodeId = makeIdFactory("FactNodeId");

export type ConceptId = Brand<string, "ConceptId">;
export const ConceptId = makeIdFactory("ConceptId");

export type BlockId = Brand<string, "BlockId">;
export const BlockId = makeIdFactory("BlockId");

export type PageId = Brand<string, "PageId">;
export const PageId = makeIdFactory("PageId");

export type LearningObjectiveId = Brand<string, "LearningObjectiveId">;
export const LearningObjectiveId = makeIdFactory("LearningObjectiveId");

export type EdgeId = Brand<string, "EdgeId">;
export const EdgeId = makeIdFactory("EdgeId");

export type GlossaryEntryId = Brand<string, "GlossaryEntryId">;
export const GlossaryEntryId = makeIdFactory("GlossaryEntryId");

export type StaleDependencyQueueId = Brand<string, "StaleDependencyQueueId">;
export const StaleDependencyQueueId = makeIdFactory("StaleDependencyQueueId");

export type ValidationResultId = Brand<string, "ValidationResultId">;
export const ValidationResultId = makeIdFactory("ValidationResultId");

export type ReviewRecordId = Brand<string, "ReviewRecordId">;
export const ReviewRecordId = makeIdFactory("ReviewRecordId");

export type RfcId = Brand<string, "RfcId">;
export const RfcId = makeIdFactory("RfcId");

export type AdrId = Brand<string, "AdrId">;
export const AdrId = makeIdFactory("AdrId");

export type ExceptionRecordId = Brand<string, "ExceptionRecordId">;
export const ExceptionRecordId = makeIdFactory("ExceptionRecordId");

export type OverrideRecordId = Brand<string, "OverrideRecordId">;
export const OverrideRecordId = makeIdFactory("OverrideRecordId");

export type AuditLogId = Brand<string, "AuditLogId">;
export const AuditLogId = makeIdFactory("AuditLogId");

export type DuplicateCheckId = Brand<string, "DuplicateCheckId">;
export const DuplicateCheckId = makeIdFactory("DuplicateCheckId");

/** P2-F (migration 0036) — bkz. `entities.ts` `GovernanceEvent` doc'u. */
export type GovernanceEventId = Brand<string, "GovernanceEventId">;
export const GovernanceEventId = makeIdFactory("GovernanceEventId");

/**
 * Kimliklendirilmiş kullanıcı. Technical Architecture §12.1 mevcut
 * Supabase Auth oturum mekanizmasının yeniden kullanıldığını belirtir;
 * rol bağlama mekanizması ise B-1 ile IMPLEMENTATION BLOCKED'dır
 * (bkz. `roles.ts`).
 */
export type UserId = Brand<string, "UserId">;
export const UserId = makeIdFactory("UserId");
