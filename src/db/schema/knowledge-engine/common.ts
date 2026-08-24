import { sql } from "drizzle-orm";
import { check, text, timestamp, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

/**
 * Knowledge Engine — ortak kolon grupları ve paylaşılan check'ler.
 *
 * Technical Architecture §3.1 Conventions:
 * - "Ownership columns apply to owned content aggregates only (Fact Node,
 *   Concept, Block, Page, Learning Objective — Content Spec §18.2, §18.5).
 *   Operational and governance records ... are not owned content; they
 *   carry actor/approver columns instead."
 * - "`scope` is a presentation-layer field, not a universal column ...
 *   Fact Nodes and Concepts are locale-neutral; only the Block
 *   presentation layer ... localize. Therefore scope lives on `block`,
 *   `glossary_entry`, and `page` — never on `fact_node` or `concept`."
 *   (R2-01)
 */

/**
 * Sahiplenilen içerik agregatları — Content Spec §18.5.
 *
 * Full Red Team Finding 11 (Sprint 0/2'de dürüstçe işaretlenmişti):
 * `updated_at` o zaman fiilen ÖLÜ bir kolondu, çünkü hiçbir repository bu
 * beş tablodan (fact_node, concept, block, page, learning_objective)
 * herhangi biri için bir UPDATE metodu sunmuyordu. Bu artık DOĞRU DEĞİL —
 * P2-C (`updateStatusIfCurrent`/`updateCanonicalNameIfCurrent`, concept/
 * block/page) ve P2-F (`transferOwnershipIfCurrent`, tüm beşi) koşullu
 * (CAS) UPDATE metotları ekledi; hepsi SET clause'unda `updatedAt: new
 * Date()` içerir (bkz. `repositories/knowledge-engine/drizzle/*.repository.ts`).
 * `updated_at` artık GERÇEKTEN "son değişiklik zamanı"dır — yalnızca
 * `insert` anında set edilip bir daha değişmeyen bir kolon DEĞİLDİR.
 */
export function keOwnedColumns() {
  return {
    id: uuid("id").primaryKey().defaultRandom(),
    unitOwnerId: uuid("unit_owner_id").notNull(),
    domainOwnerId: uuid("domain_owner_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  };
}

/** Yalnızca block / glossary_entry / page üzerinde — Content Spec §21.4 tek rezerve scope */
export function scopeColumn() {
  return text("scope").notNull().default("KPSS/tr-TR");
}

/**
 * Semantik sürüm formatı (MAJOR.MINOR.PATCH) — Architecture §4.3 "a check
 * on format (S-03)". Yalnızca BİÇİM denetlenir; MAJOR/MINOR/PATCH artış
 * KARARI (Content Spec §9.3) domain katmanının sorumluluğudur, burada
 * denetlenmez.
 */
export function semanticVersionCheck(constraintName: string, column: AnyPgColumn) {
  return check(constraintName, sql`${column} ~ '^[0-9]+\\.[0-9]+\\.[0-9]+$'`);
}
