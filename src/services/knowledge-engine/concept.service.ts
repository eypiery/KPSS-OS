import type { ConceptId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import type { KeStatus } from "@/domain/knowledge-engine/shared/enums";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import type { Result } from "@/domain/knowledge-engine/shared/result";

/**
 * `ConceptService` — Technical Architecture §6: Concept Registry CRUD.
 */
export type CreateConceptInput = Omit<Concept, "id" | "createdAt" | "updatedAt" | "lifecycleStatus">;

export interface ConceptService {
  create(input: CreateConceptInput, actingAs: Role): Promise<Concept>;
  addAlias(conceptId: ConceptId, alias: string, actingAs: Role): Promise<void>;
}

/**
 * P2-E (Concept Merge) — `merge`in dönüş tipi bilerek `Promise<void>`
 * (Sprint 0'ın diğer beş operasyonuyla aynı frozen desen — bkz. `rename`/
 * `deprecate` gibi throw-tabanlı) OLARAK KALMADI: merge, ALTI ayrı
 * biçimde (not_found×2, same_concept, invalid_lifecycle×2, stale_state,
 * contradicts_conflict, redirect_conflict) reddedilebilen TEK bir atomik
 * operasyondur — bunların hepsini bir tek `throw new Error(string)`la
 * ifade etmek, çağıranın ret NEDENİNİ programatik olarak ayırt etmesini
 * (mesaj-string eşleştirmesi dışında) İMKANSIZ kılardı. `LifecycleService.
 * transition`/`ReviewService.submitOutcome` ZATEN aynı sınıf problemi
 * `Result<T, E>` ile çözer — merge için de AYNI, zaten var olan sözleşme
 * kullanılır (yeni bir mekanizma İCAT EDİLMEDİ). Diğer beş operasyon
 * (rename/split/deprecate/redirect/alias) DEĞİŞMEDİ — yalnızca merge'in
 * kendine özgü çok-nedenli ret uzayı bu değişikliği haklı çıkarır.
 *
 * P2-E.2 — `graph_conflict` eklendi: Decision Packet 3 OPTION A ile
 * graph edge'ler de artık "kaybedene bağlı referanslar" kapsamına girer
 * (kaybeden/kazanan arasında DOĞRUDAN bir kenar varsa repoint bunu bir
 * `winner->winner` self-edge'e çevirirdi — geçersiz). `contradicts`
 * tipi kenarlar için var olan `contradicts_conflict` DEĞİŞMEDİ (o zaten
 * doğru/anlamlı bir neden taşıyordu — bkz. görev şartnamesi §3: "unless
 * an existing variant already truthfully represents it"); `graph_conflict`
 * yalnızca DİĞER (contradicts DIŞI) tiplerdeki doğrudan kenarlar içindir.
 */
export type MergeRejected =
  | { readonly reason: "not_found"; readonly which: "losing" | "winning" }
  | { readonly reason: "same_concept" }
  | { readonly reason: "invalid_lifecycle"; readonly conceptId: ConceptId; readonly status: KeStatus }
  | { readonly reason: "stale_state" }
  | { readonly reason: "contradicts_conflict" }
  | { readonly reason: "redirect_conflict" }
  | { readonly reason: "graph_conflict" };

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
  /**
   * Kaybeden `deprecated` + kazanana `redirect`; kaybedene bağlı tüm
   * referanslar (fact_node, block_concept, glossary_entry,
   * learning_objective, graph edge — P2-E.2, Decision Packet 3 Option A)
   * kazanana taşınır — TEK atomik işlem, kısmi başarı YOKTUR (bkz.
   * `MergeRejected` doc'u).
   */
  merge(losingConceptId: ConceptId, winningConceptId: ConceptId, actor: UserId, reason: string): Promise<Result<void, MergeRejected>>;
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
