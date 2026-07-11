import type { ConceptId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";

/**
 * `ConceptService` — Technical Architecture §6: Concept Registry CRUD.
 */
export type CreateConceptInput = Omit<Concept, "id" | "createdAt" | "updatedAt" | "lifecycleStatus">;

export interface ConceptService {
  create(input: CreateConceptInput, actingAs: Role): Promise<Concept>;
  addAlias(conceptId: ConceptId, alias: string, actingAs: Role): Promise<void>;
}

/**
 * `ConceptLifecycleService` — Technical Architecture §6.
 *
 * Content Spec §7.5: altı operasyon (rename, alias, merge, split,
 * deprecate, redirect). Genel kural (§7.5): `concept_id` HİÇBİR
 * operasyonda değişmez; her operasyon Governance kaydına yazılır (kim,
 * ne zaman, neden → `ConceptLifecycleEvent`).
 *
 * Yetki: Domain Owner otoritesi (Content Spec §18.5).
 */
export interface ConceptLifecycleService {
  /** Kanonik ad değişir; Concept ID sabit kalır; eski ad otomatik `alias` olur. */
  rename(conceptId: ConceptId, newCanonicalName: string, actor: UserId, reason: string): Promise<Concept>;
  /** Kaybeden `deprecated` + kazanana `redirect`; kaybedene bağlı tüm referanslar kazanana taşınır. */
  merge(losingConceptId: ConceptId, winningConceptId: ConceptId, actor: UserId, reason: string): Promise<void>;
  /**
   * Her bağlı referans elle doğru yeni kavrama atanır — otomatik atama
   * YASAKTIR (§7.5: "çünkü anlam ayrımı insan kararı gerektirir"). Bu
   * arayüz yalnızca operasyonun başlatılmasını temsil eder; referans
   * yeniden atama insan kararına bağlı ayrı bir adımdır.
   */
  split(conceptId: ConceptId, actor: UserId, reason: string): Promise<{ readonly originalConceptId: ConceptId }>;
  /** Yeni içerikte kullanımı engellenir; mevcut referanslar için geçiş süresi/redirect tanımlanabilir. Silinmez. */
  deprecate(conceptId: ConceptId, actor: UserId, reason: string): Promise<void>;
  /** Zinciri döngüsüz ve en fazla 1 sıçrama derinliğinde çözümlenir (A→B→C ⇒ A→C). */
  redirect(fromConceptId: ConceptId, toConceptId: ConceptId, actor: UserId, reason: string): Promise<void>;
}
